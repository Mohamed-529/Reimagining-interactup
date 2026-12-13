import { useState } from 'react';
import type { Programme } from './types';
import { goals } from './types';
export function useFilters() {
  const params = new URLSearchParams(location.search);
  const [search, setSearch] = useState(params.get('q') ?? '');
  const [goal, setGoal] = useState(params.get('goal') ?? '');
  const [audience, setAudience] = useState(params.get('audience') ?? '');
  function update(key: 'goal' | 'q' | 'audience', value: string) {
    if (value) params.set(key, value);
    else params.delete(key);
    history.replaceState({}, '', location.pathname + (params.size ? '?' + params.toString() : ''));
    if (key === 'q') setSearch(value);
    else if (key === 'goal') setGoal(value);
    else setAudience(value);
  }
  function matches(item: Programme) {
    return (
      (!goal || goal === item.goal) &&
      (!audience || audience === item.audience || item.audience === 'Everyone') &&
      [item.title, item.goal, item.summary, item.format, item.location]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase())
    );
  }
  return { search, goal, audience, update, matches, selected: goals.find((g) => g === goal) };
}
