import { ClientError, errorMessage } from '../api';

export function ErrorState({ error, retry }: { error: unknown; retry: () => void }) {
  const denied = error instanceof ClientError && error.code === 'PERMISSION_DENIED';
  return (
    <section className="error-state" role="alert">
      <h2>{denied ? 'Access needed' : 'Unable to load release context'}</h2>
      <p>{errorMessage(error)}</p>
      <button onClick={retry}>Try again</button>
    </section>
  );
}
