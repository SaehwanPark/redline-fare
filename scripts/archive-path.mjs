// Keep recorded release names when auditing a historical build.
export function archiveName(version) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Expected a release version');
  const [major, minor] = version.split('.').map(Number);
  const project =
    major === 0 || (major === 1 && minor < 14)
      ? 'philly-fare'
      : major === 1 && minor < 83
        ? 'redline-fare'
        : 'drive-lets-drive';
  return project + '-' + version + '.zip';
}
export function archivePath(version) {
  return 'artifacts/' + archiveName(version);
}
