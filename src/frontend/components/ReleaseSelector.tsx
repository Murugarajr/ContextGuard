import type { ReleaseOption } from '../../shared/types/release';

export function ReleaseSelector({
  releases,
  value,
  onChange,
}: {
  releases: ReleaseOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="release-selector">
      <label htmlFor="release">Release</label>
      <select id="release" value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">Choose a fix version or release epic</option>
        {(['version', 'epic'] as const).map((kind) => (
          <optgroup key={kind} label={kind === 'version' ? 'Fix versions' : 'Release epics'}>
            {releases
              .filter((release) => release.kind === kind)
              .map((release) => (
                <option key={`${kind}:${release.id}`} value={`${kind}:${release.id}`}>
                  {release.title} · {release.status}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
      <p className="muted">View the Jira work linked to a release in this project.</p>
    </div>
  );
}
