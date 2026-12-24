import { useCallback, useEffect, useState } from 'react';

/** Loads data for an admin page and runs changes, showing any error. */
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    try {
      setData(await load());
    } catch (error) {
      setMessage((error as Error).message);
    }
  }, [load]);

  useEffect(() => {
    reload();
  }, [reload]);

  /** Returns true when the change was saved. */
  async function run(change: () => Promise<unknown>) {
    setBusy(true);
    setMessage('');
    let saved = true;
    try {
      await change();
    } catch (error) {
      setMessage((error as Error).message);
      saved = false;
    }
    await reload();
    setBusy(false);
    return saved;
  }

  return { data, message, busy, run, reload };
}
