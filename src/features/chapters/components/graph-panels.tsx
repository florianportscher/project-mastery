import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { GraphEdit } from "@/features/chapters/domain/graph";
import {
  changeGroup,
  connect,
  moveToGroup,
  removeArrow,
  removeBox,
  removeGroup,
  setArrowText,
} from "@/features/chapters/domain/graph-edit";

export type Selection = { kind: "box" | "group" | "arrow"; id: string } | null;

export type Where = { at?: { x: number; y: number }; groupId?: string };

/** What the panels beside the canvas need of the editor. */
type PanelProps = {
  edit: GraphEdit;
  name: (kcId: string) => string;
  editable: boolean;
  change: (step: (current: GraphEdit) => GraphEdit) => void;
  select: (selection: Selection) => void;
};

const NO_GROUP = "none";

/** A choice among named options; `value` "" shows the placeholder. */
function Choice({
  value,
  placeholder,
  options,
  disabled,
  label,
  onChange,
}: {
  value: string;
  placeholder: string;
  options: Array<{ value: string; label: string }>;
  disabled: boolean;
  label?: string;
  onChange: (value: string) => void;
}) {
  return (
    <Select value={value} disabled={disabled} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="w-full min-w-0">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const groupOptions = (edit: GraphEdit) =>
  edit.groups.map((group) => ({
    value: group.id,
    label: group.name || "Group",
  }));

const PANEL = "flex flex-col gap-2 rounded-md border p-3 text-sm";

/** The loose boxes beside the graph, and Add a group. */
export function NewIdeas({
  edit,
  name,
  editable,
  loose,
  place,
  addGroup,
}: Pick<PanelProps, "edit" | "name" | "editable"> & {
  loose: string[];
  place: (kcId: string, where?: Where) => void;
  addGroup: () => void;
}) {
  return (
    <section aria-label="New ideas" className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold">New ideas</h2>
      {loose.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Every idea of your chapters is in the graph.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {loose.map((kcId) => (
            <li
              key={kcId}
              draggable={editable}
              onDragStart={(event) =>
                event.dataTransfer.setData("text/kc", kcId)
              }
              className="flex flex-col gap-1 rounded-md border bg-card px-2 py-1.5 text-sm"
            >
              <span>{name(kcId)}</span>
              <span className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!editable}
                  aria-label={`Add ${name(kcId)} to the graph`}
                  onClick={() => place(kcId)}
                >
                  Add
                </Button>
                {edit.groups.length > 0 && (
                  <Choice
                    label={`Add ${name(kcId)} to a group`}
                    value=""
                    placeholder="Add to group…"
                    disabled={!editable}
                    options={groupOptions(edit)}
                    onChange={(groupId) => place(kcId, { groupId })}
                  />
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Button variant="outline" disabled={!editable} onClick={addGroup}>
        Add a group
      </Button>
    </section>
  );
}

/** What can be done with the box, group or arrow the Student chose. */
export function SelectedPanel({
  selected,
  wrongReason,
  ...panel
}: PanelProps & {
  selected: Selection;
  /** Why the last comparison called an arrow wrong, by arrow. */
  wrongReason: ReadonlyMap<string, string>;
}) {
  const { edit, name, editable, change, select } = panel;
  if (selected?.kind === "box") {
    const box = edit.boxes.find((b) => b.kcId === selected.id);
    if (!box) return null;
    return (
      <section aria-label="Selected idea" className={PANEL}>
        <h2 className="font-semibold">{name(box.kcId)}</h2>
        <label className="flex flex-col gap-1">
          Group
          <Choice
            value={box.groupId ?? NO_GROUP}
            placeholder="No group"
            disabled={!editable}
            options={[
              { value: NO_GROUP, label: "No group" },
              ...groupOptions(edit),
            ]}
            onChange={(value) =>
              change((current) =>
                moveToGroup(
                  current,
                  box.kcId,
                  value === NO_GROUP ? null : value,
                ),
              )
            }
          />
        </label>
        <label className="flex flex-col gap-1">
          Draw an arrow to
          <Choice
            value=""
            placeholder="Choose an idea…"
            disabled={!editable}
            options={edit.boxes
              .filter((other) => other.kcId !== box.kcId)
              .map((other) => ({
                value: other.kcId,
                label: name(other.kcId),
              }))}
            onChange={(to) => {
              const id = crypto.randomUUID();
              change((current) => connect(current, id, box.kcId, to));
              select({ kind: "arrow", id });
            }}
          />
        </label>
        <Button
          variant="outline"
          disabled={!editable}
          onClick={() => {
            change((current) => removeBox(current, box.kcId));
            select(null);
          }}
        >
          Take out of the graph
        </Button>
      </section>
    );
  }
  if (selected?.kind === "group") {
    const group = edit.groups.find((g) => g.id === selected.id);
    if (!group) return null;
    return (
      <section aria-label="Selected group" className={PANEL}>
        <label className="flex flex-col gap-1">
          Name of the group
          <Input
            value={group.name}
            maxLength={200}
            disabled={!editable}
            onChange={(event) =>
              change((current) =>
                changeGroup(current, group.id, { name: event.target.value }),
              )
            }
          />
        </label>
        <Button
          variant="outline"
          disabled={!editable}
          onClick={() => {
            change((current) => removeGroup(current, group.id));
            select(null);
          }}
        >
          Delete the group
        </Button>
      </section>
    );
  }
  if (selected?.kind === "arrow") {
    const arrow = edit.arrows.find((a) => a.id === selected.id);
    if (!arrow) return null;
    return (
      <section aria-label="Selected arrow" className={PANEL}>
        <h2 className="font-semibold">
          {name(arrow.from)} → {name(arrow.to)}
        </h2>
        <label className="flex flex-col gap-1">
          What does this arrow mean?
          <Input
            value={arrow.text}
            maxLength={500}
            disabled={!editable}
            placeholder="for example: is needed for"
            onChange={(event) =>
              change((current) =>
                setArrowText(current, arrow.id, event.target.value),
              )
            }
          />
        </label>
        {wrongReason.has(arrow.id) && (
          <p role="note" className="text-destructive">
            {wrongReason.get(arrow.id)}
          </p>
        )}
        <Button
          variant="outline"
          disabled={!editable}
          onClick={() => {
            change((current) => removeArrow(current, arrow.id));
            select(null);
          }}
        >
          Delete the arrow
        </Button>
      </section>
    );
  }
  return null;
}

/** What the last comparison found. */
export function Findings({
  wrong,
  missing,
}: {
  wrong: Array<{
    id: string;
    from: string;
    to: string;
    text: string;
    reason: string;
  }>;
  missing: Array<{ from: string; to: string; text: string }>;
}) {
  if (wrong.length === 0 && missing.length === 0) return null;
  return (
    <section aria-label="Compare" className="flex flex-col gap-3 text-sm">
      {wrong.length > 0 && (
        <div>
          <h2 className="font-semibold">
            These arrows contradict the Materials
          </h2>
          <ul className="list-disc pl-5">
            {wrong.map((w) => (
              <li key={w.id}>
                {w.from} → {w.to}
                {w.text && ` (${w.text})`}: {w.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
      {missing.length > 0 && (
        <div>
          <h2 className="font-semibold">Connections that may be missing</h2>
          <ul className="list-disc pl-5">
            {missing.map((m) => (
              <li key={`${m.from}>${m.to}`}>
                {m.from} → {m.to}
                {m.text && `: ${m.text}`}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
