import { useId, useRef, useState } from "react";
import { PROVINCES, searchTowns, townCaption, type SearchArea, type Town } from "./towns";
import "./townSearch.css";

export default function TownPicker({ label, province, area, onProvinceChange, onSelect }: {
  label: string;
  province: string;
  area?: SearchArea;
  onProvinceChange: (province: string) => void;
  onSelect: (town: Town) => void;
}) {
  const [query, setQuery] = useState("");
  const details = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const firstResult = useRef<HTMLButtonElement>(null);
  const id = useId();
  const results = province ? searchTowns(query, province) : [];

  function close() {
    if (details.current) details.current.open = false;
    summary.current?.focus();
  }

  function select(town: Town) {
    onSelect(town);
    close();
  }

  return <div className="town-picker">
    <label className="town-picker-field">
      <span>Province</span>
      <select value={province} onChange={(event) => {
        if (details.current) details.current.open = false;
        setQuery("");
        onProvinceChange(event.currentTarget.value);
      }}>
        <option value="" disabled>Choose a province</option>
        {PROVINCES.map((name) => <option key={name}>{name}</option>)}
      </select>
    </label>
    <div className="town-picker-field">
      <span id={id}>{label}</span>
      {province ? <details ref={details} onToggle={(event) => {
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
          <span id={`${id}-selection`}>{area ? townCaption(area) : "Choose a town or city"}</span>
        </summary>
        <div className="town-picker-results">
          <label htmlFor={`${id}-query`}>Search towns</label>
          <input id={`${id}-query`} ref={field} type="search" autoComplete="off"
            placeholder="Town or city" value={query}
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
      </details> : <button className="town-picker-unavailable" type="button" disabled aria-labelledby={`${id} ${id}-selection`}>
        <span id={`${id}-selection`}>{area?.label ?? "Choose a province first"}</span>
      </button>}
    </div>
  </div>;
}
