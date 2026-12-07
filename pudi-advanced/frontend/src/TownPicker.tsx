import { useId, useRef, useState } from "react";
import { searchTowns, townCaption, type SearchArea, type Town } from "./towns";
import "./townSearch.css";

export default function TownPicker({ label, area, onSelect }: {
  label: string;
  area?: SearchArea;
  onSelect: (town: Town) => void;
}) {
  const [query, setQuery] = useState("");
  const details = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const firstResult = useRef<HTMLButtonElement>(null);
  const id = useId();
  const results = searchTowns(query);

  function close() {
    if (details.current) details.current.open = false;
    summary.current?.focus();
  }

  function select(town: Town) {
    onSelect(town);
    close();
  }

  return <div className="town-picker">
    <span id={id}>{label}</span>
    <details ref={details} onToggle={(event) => {
      if (event.currentTarget.open) {
        field.current?.focus();
      } else {
        setQuery("");
      }
    }} onKeyDown={(event) => {
      if (event.key === "Escape" && details.current?.open) {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
    }} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
    }}>
      <summary ref={summary} aria-labelledby={`${id} ${id}-selection`}>
        <span id={`${id}-selection`}>{area ? townCaption(area) : "Choose a town"}</span>
      </summary>
      <div className="town-picker-results">
        <label htmlFor={`${id}-query`}>Search towns</label>
        <input id={`${id}-query`} ref={field} type="search" autoComplete="off"
          placeholder="Town or province" value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === "ArrowDown") {
              event.preventDefault();
              if (event.key === "Enter" && results.length > 0) select(results[0]);
              else firstResult.current?.focus();
            }
          }} />
        {results.length > 0 ? <ul aria-label="Matching towns">
          {results.map((town, i) => <li key={town.id}>
            <button type="button" ref={i === 0 ? firstResult : undefined}
              onClick={() => select(town)}>{townCaption(town)}</button>
          </li>)}
        </ul> : <p role="status">No matching towns.</p>}
      </div>
    </details>
  </div>;
}
