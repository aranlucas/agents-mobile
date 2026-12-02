// @ag-ui/client 1.0.5 declares zod as a peer. CopilotKit core/shared depend on
// zod 3 while this app uses zod 4, so pnpm installs two copies of
// @ag-ui/client whose AbstractAgent classes are incompatible (and Metro would
// bundle both). Give it a regular zod 3 dependency, matching CopilotKit, so it
// resolves to a single copy.
function readPackage(pkg) {
  if (pkg.name === "@ag-ui/client" && pkg.peerDependencies?.zod) {
    delete pkg.peerDependencies.zod;

    if (pkg.peerDependenciesMeta) delete pkg.peerDependenciesMeta.zod;
    pkg.dependencies = { ...pkg.dependencies, zod: "^3.25.75" };
  }

  return pkg;
}

module.exports = { hooks: { readPackage } };
