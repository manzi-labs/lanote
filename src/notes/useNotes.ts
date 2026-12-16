import { useMemo, useReducer } from "react";

export type Note = { id: string; title: string; doc: string };

type NotesState = {
  notes: Record<string, Note>; // every note we know about
  openIds: string[]; // the tab strip, in order
  activeId: string | null; // the visible tab
};

type Action =
  | { type: "new"; id: string }
  | { type: "open"; id: string }
  | { type: "activate"; id: string }
  | { type: "close"; id: string }
  | { type: "cycle"; dir: 1 | -1 }
  | { type: "update-doc"; id: string; doc: string };

/** The title is the first "# heading", like Obsidian's inline title. */
export function titleFromDoc(doc: string) {
  return doc.match(/^#\s+(.+)$/m)?.[1].trim() || "Untitled";
}

function makeNote(id: string, doc: string): Note {
  return { id, doc, title: titleFromDoc(doc) };
}

function reducer(state: NotesState, action: Action): NotesState {
  switch (action.type) {
    case "new": {
      const note = makeNote(action.id, "");
      return {
        notes: { ...state.notes, [note.id]: note },
        openIds: [...state.openIds, note.id],
        activeId: note.id,
      };
    }
    case "open": {
      const openIds = state.openIds.includes(action.id)
        ? state.openIds
        : [...state.openIds, action.id];
      return { ...state, openIds, activeId: action.id };
    }
    case "activate":
      return { ...state, activeId: action.id };
    case "close": {
      const index = state.openIds.indexOf(action.id);
      if (index === -1) return state;
      const openIds = state.openIds.filter((id) => id !== action.id);
      const activeId =
        state.activeId === action.id
          ? (openIds[index] ?? openIds[index - 1] ?? null)
          : state.activeId;
      return { ...state, openIds, activeId };
    }
    case "cycle": {
      const { openIds, activeId } = state;
      if (openIds.length === 0) return state;
      const index = activeId ? openIds.indexOf(activeId) : 0;
      const next = (index + action.dir + openIds.length) % openIds.length;
      return { ...state, activeId: openIds[next] };
    }
    case "update-doc": {
      const note = state.notes[action.id];
      if (!note || note.doc === action.doc) return state;
      return {
        ...state,
        notes: { ...state.notes, [note.id]: makeNote(note.id, action.doc) },
      };
    }
  }
}

const WELCOME = `# Welcome to lanote

Some **bold**, *italic*, ~~struck~~ and \`inline code\`, plus a [link](https://example.com).

## Lists

- a bullet
- another

1. first
2. second

- [ ] a task
- [x] a done task

> a quote
> over two lines

\`\`\`ts
const answer: number = 42;
\`\`\`

| a | b |
| - | - |
| 1 | 2 |
`;

function initialState(): NotesState {
  const seed = [makeNote("welcome", WELCOME)];
  return {
    notes: Object.fromEntries(seed.map((n) => [n.id, n])),
    openIds: seed.map((n) => n.id),
    activeId: seed[0].id,
  };
}

export function useNotes() {
  const [state, dispatch] = useReducer(reducer, undefined, initialState);

  // dispatch never changes, so neither does this object.
  const actions = useMemo(
    () => ({
      // ids are made here, not in the reducer: reducers must be pure
      newNote: () => dispatch({ type: "new", id: crypto.randomUUID() }),
      open: (id: string) => dispatch({ type: "open", id }),
      activate: (id: string) => dispatch({ type: "activate", id }),
      close: (id: string) => dispatch({ type: "close", id }),
      cycle: (dir: 1 | -1) => dispatch({ type: "cycle", dir }),
      updateDoc: (id: string, doc: string) =>
        dispatch({ type: "update-doc", id, doc }),
    }),
    [],
  );

  return {
    tabs: state.openIds.map((id) => state.notes[id]),
    active: state.activeId ? state.notes[state.activeId] : null,
    actions,
  };
}

export type NoteActions = ReturnType<typeof useNotes>["actions"];
