"use client";

/** L'appel : tout le monde est présent, on touche seulement ceux qui ne sont pas là. */
export function AbsentPicker({ groups, absent, onChange }: {
  groups: Array<{ key: string; title?: string; people: Array<{ id: string; name: string }> }>;
  absent: ReadonlySet<string>;
  onChange: (absent: Set<string>) => void;
}) {
  const toggle = (id: string) => {
    const next = new Set(absent);
    if (!next.delete(id)) next.add(id);
    onChange(next);
  };
  return (
    <div className="absent-picker">
      {groups.map((group) => (
        <div key={group.key} role="group" aria-label={group.title ?? "Étudiants"}>
          {group.title && <h4>{group.title}</h4>}
          <ul>
            {group.people.map((person) => {
              const away = absent.has(person.id);
              return (
                <li key={person.id}>
                  <button type="button" aria-pressed={away} onClick={() => toggle(person.id)}><strong>{person.name}</strong><em>{away ? "Absent" : "Présent"}</em></button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
