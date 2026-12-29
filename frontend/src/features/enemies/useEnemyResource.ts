import { useEffect, useState } from 'react';

export function useEnemyResource<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [attempt, retry] = useState(0);
  const [state, setState] = useState<{ data: T | null; loading: boolean; error: string | null }>({
    data: null,
    loading: true,
    error: null,
  });
  useEffect(() => {
    const controller = new AbortController();
    setState({ data: null, loading: true, error: null });
    load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setState({ data, loading: false, error: null });
      },
      (error: unknown) => {
        if (!controller.signal.aborted)
          setState({
            data: null,
            loading: false,
            error: error instanceof Error ? error.message : '敵キャラ情報を取得できませんでした。',
          });
      },
    );
    return () => controller.abort();
  }, [load, attempt]);
  return { ...state, retry: () => retry((n) => n + 1) };
}
