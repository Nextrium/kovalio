import { parseInput, EnsureProjectBody, BuildAccessBody, type ProjectOperations, type SourceOperations, type DeploymentOperations } from "@repo/contracts";
import type { DeploySourceInput, SourceDeploymentResult } from "./source-input";
import { runtimeNeedsInstall } from "@repo/core";

/** Identical orchestration for native and remote sources; transports only stage the bytes. */
export async function deploySourceWorkflow(ship: { projects: ProjectOperations; sources: SourceOperations; deployments: DeploymentOperations }, input: DeploySourceInput): Promise<SourceDeploymentResult> {
  const { source, signal, onStep } = input;
  const step = (message: string) => { signal?.throwIfAborted(); onStep?.(message); };
  step("Preparing source");
  const session = await ship.sources.stage({ source, name: input.name, projectId: input.projectId, serverId: input.serverId }, { signal, onStep });
  step("Detecting build config");
  const scan = await ship.sources.scan(session.sessionId);
  const serverId = scan.serverId ?? session.serverId ?? input.serverId;
  const services = scan.services?.map(service => ({ ...service, commandArgv: service.commandArgv ?? undefined }));
  step("Creating project");
  const hasBuild = Boolean(scan.buildCommand) || runtimeNeedsInstall(scan.stack, scan.runtimeVersion, scan.installCommand), hasServer = scan.workloadType !== "worker" && Boolean(scan.startCommand);
  // Kovalio fork: an explicit name wins. A detected name could match, and then
  // overwrite, another project whose package.json carries the same name.
  const projectName = (input.projectId ? scan.name || input.name : input.name || scan.name) || "app";
  const ensured = await ship.projects.ensure(parseInput(EnsureProjectBody, {
    name: projectName, projectId: input.projectId, serverId,
    deploymentEnvironment: input.environment,
    gitProvider: "upload", uploadSessionId: session.sessionId,
    framework: scan.stack, projectType: scan.projectType, packageManager: scan.packageManager,
    installCommand: scan.installCommand, buildCommand: scan.buildCommand, startCommand: scan.startCommand || undefined,
    releaseCommands: scan.releaseCommands,
    roles: scan.roles,
    outputDirectory: scan.outputDirectory, rootDirectory: scan.rootDirectory, buildImage: scan.buildImage, runtimeVersion: scan.runtimeVersion, runtimeImage: scan.runtimeImage,
    productionPaths: Array.isArray(scan.productionPaths) ? scan.productionPaths.join(",") : undefined,
    hasBuild, hasServer, productionMode: scan.productionMode ?? (hasServer ? "standalone" : "static"),
    workloadType: scan.workloadType, runtimeMode: scan.runtimeMode,
    ...(hasServer && scan.port ? { port: scan.port } : {}),
    ...(services?.length ? { services } : {}),
    monorepoApps: scan.monorepoApps, monorepoWorkspace: scan.monorepoWorkspace,
    composePath: scan.composePath, volumes: scan.volumes, routingConfig: scan.routing,
  }));
  // Kovalio fork: domains declared in kovalio.json apply to a new project only, so
  // a redeploy never replaces the ones managed in the dashboard.
  const declared = (scan as { publicEndpoints?: unknown }).publicEndpoints;
  if (ensured.created && Array.isArray(declared) && declared.length)
    await ship.projects.ensure(parseInput(EnsureProjectBody, {
      name: projectName, projectId: ensured.project_id,
      // The server drops an endpoint that names neither a port nor a path.
      publicEndpoints: declared.map(endpoint => endpoint.port || endpoint.targetPath ? endpoint
        : { ...endpoint, ...(hasServer && scan.port ? { port: scan.port } : { targetPath: "/" }) }),
    }));
  step("Deploying");
  const deployment = await ship.deployments.buildAccess(parseInput(BuildAccessBody, {
    projectId: ensured.project_id, uploadSessionId: session.sessionId,
    ...(serverId ? { serverId } : {}),
    environment: input.environment,
    ...(services?.length ? { services } : {}),
    ...(input.serviceIds?.length ? { serviceIds: input.serviceIds } : {}),
  }));
  return { deployment_id: deployment.deployment_id, project_id: deployment.project_id,
    ...(scan.configDiagnostics && { configDiagnostics: scan.configDiagnostics }) };
}
