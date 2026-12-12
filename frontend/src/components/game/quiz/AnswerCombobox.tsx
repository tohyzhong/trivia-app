import React, { useEffect, useId, useRef, useState } from "react";
import { api } from "../../../utils/api";
import { normalizeAnswer } from "../../../utils/normalizeAnswer";

/** How long typing must pause before the server is asked, so a burst of keys is one request. */
const SEARCH_PAUSE_MS = 150;
/** The server answers nothing for less, so the client does not ask. */
const MIN_SEARCH_LENGTH = 2;

/**
 * The suggestions for what is typed: `search` waits for a pause in typing, asks the server and
 * keeps only the newest reply. `active` is the highlighted suggestion (-1 for none).
 */
function useSuggestions(disabled: boolean) {
  const [names, setNames] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const pause = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inFlight = useRef<AbortController | undefined>(undefined);

  const cancel = () => {
    clearTimeout(pause.current);
    inFlight.current?.abort();
  };

  // A search that is waiting or running when the input goes away or is locked has no use.
  useEffect(() => {
    if (!disabled) return cancel;
  }, [disabled]);
  // Cleared while rendering, so unlocking the input cannot show the old list again.
  if (disabled && names.length > 0) setNames([]);

  const search = (text: string) => {
    cancel();
    if ([...normalizeAnswer(text)].length < MIN_SEARCH_LENGTH) {
      setNames([]);
      return;
    }
    pause.current = setTimeout(async () => {
      const mine = new AbortController();
      inFlight.current = mine;
      let found: string[] = [];
      try {
        found = await api<string[]>(
          `/api/knowledgelobby/search?q=${encodeURIComponent(text)}`,
          { signal: mine.signal }
        );
      } catch {
        // Suggestions are a convenience: the player can still type and send an answer.
      }
      // Only the newest search may show: an older reply that arrives late is dropped.
      if (mine.signal.aborted) return;
      setNames(found);
      setActive(-1);
      setOpen(true);
    }, SEARCH_PAUSE_MS);
  };

  const expanded = open && !disabled && names.length > 0;
  // Closing also stops a search still on its way, so its reply cannot open the list again.
  const close = () => {
    cancel();
    setOpen(false);
    setActive(-1);
  };

  return { names, expanded, active, setActive, close, search };
}

interface SuggestionListProps {
  id: string;
  label: string;
  names: string[];
  active: number;
  optionId: (index: number) => string;
  onTake: (name: string) => void;
}

const SuggestionList: React.FC<SuggestionListProps> = ({
  id,
  label,
  names,
  active,
  optionId,
  onTake
}) => (
  // The mouse must not move focus out of the input, or its blur would close the list before the
  // click lands (a click on the list's scrollbar included).
  <div
    className="input-dropdown"
    onMouseDown={(event) => event.preventDefault()}
  >
    <ul id={id} role="listbox" aria-label={label}>
      {names.map((name, index) => (
        <li
          key={name}
          id={optionId(index)}
          role="option"
          aria-selected={index === active}
          className={index === active ? "input-selected" : ""}
          onMouseDown={() => onTake(name)}
        >
          {name}
        </li>
      ))}
    </ul>
  </div>
);

interface AnswerComboboxProps {
  /** The accessible name of the input. */
  label: string;
  value: string;
  onChange: (text: string) => void;
  /** Enter was pressed with no suggestion highlighted: send the typed text. */
  onSubmit: () => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

/**
 * A text input that suggests answer names from the server as the player types (the ARIA
 * combobox pattern with a listbox popup). Arrow keys highlight a suggestion and Enter takes it;
 * Enter with nothing highlighted sends the typed text, so answering never needs the mouse.
 */
const AnswerCombobox: React.FC<AnswerComboboxProps> = ({
  label,
  value,
  onChange,
  onSubmit,
  disabled = false,
  placeholder,
  className
}) => {
  const listId = useId();
  const { names, expanded, active, setActive, close, search } =
    useSuggestions(disabled);
  const optionId = (index: number) => `${listId}-option-${index}`;

  const take = (name: string) => {
    close();
    onChange(name);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    // Enter confirms the conversion of an input method (Japanese, Chinese), not the answer.
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Enter") {
      event.preventDefault();
      if (expanded && active >= 0) take(names[active]);
      else {
        close();
        onSubmit();
      }
    } else if (event.key === "Escape") {
      close();
    } else if (expanded && event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => Math.min(index + 1, names.length - 1));
    } else if (expanded && event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, -1));
    }
  };

  return (
    <div className="input-search">
      <input
        className={className}
        type="text"
        role="combobox"
        aria-label={label}
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined}
        aria-activedescendant={
          expanded && active >= 0 ? optionId(active) : undefined
        }
        autoComplete="off"
        placeholder={placeholder}
        value={value}
        disabled={disabled}
        onChange={(event) => {
          onChange(event.target.value);
          setActive(-1);
          search(event.target.value);
        }}
        onKeyDown={handleKeyDown}
        onBlur={close}
      />
      {expanded && (
        <SuggestionList
          id={listId}
          label={label}
          names={names}
          active={active}
          optionId={optionId}
          onTake={take}
        />
      )}
    </div>
  );
};

export default AnswerCombobox;
