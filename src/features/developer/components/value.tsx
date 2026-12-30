import type { ReactNode } from "react";
import { Markdown } from "@/components/markdown";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { title } from "@/features/developer/domain/event-text";
import type { Json } from "@/lib/supabase/database.types";

type Fields = { [key: string]: Json | undefined };
type Names = Record<string, string>;

const isFields = (value: Json | undefined): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Fields that say what an item is, the first one that is there. */
const HEADINGS = ["title", "name", "heading"];
/** Fields that number an item, shown before its heading. */
const NUMBERS = ["id", "key", "label"];

const MOST_COLUMNS = 7;

/**
 * JSON as a person reads it, whatever call it comes from: items with a title
 * as cards, items of short fields as a table, text as Markdown, and numbers
 * with the name they stand for. It covers nothing itself.
 */
export function Value({
  value,
  field = "",
  names = {},
}: {
  value: Json | undefined;
  /** The field it is in, since a number alone doesn't say what it numbers. */
  field?: string;
  /** What numbers stand for: "topic 12" for the title of that topic. */
  names?: Names;
}): ReactNode {
  if (value === null || value === undefined || value === "") {
    return <span className="text-muted-foreground">none</span>;
  }
  if (typeof value === "string") {
    return /[\n$*#]|^- /.test(value) ? (
      <Markdown className="min-w-0 [&_h1]:text-lg [&_h2]:text-base [&_h3]:text-base">
        {value}
      </Markdown>
    ) : (
      <span className="break-words">{value}</span>
    );
  }
  if (typeof value === "boolean") return <span>{value ? "yes" : "no"}</span>;
  if (typeof value === "number") {
    const name = names[`${field} ${value}`];
    return name ? (
      <Numbered number={value} name={name} />
    ) : (
      <span>{value}</span>
    );
  }
  if (Array.isArray(value)) return <List items={value} names={names} />;
  return <Card fields={value} names={names} />;
}

function Numbered({ number, name }: { number: number; name: string }) {
  return (
    <span className="break-words" title={name}>
      <span className="font-mono text-xs text-muted-foreground">{number}</span>{" "}
      {name.length > 120 ? `${name.slice(0, 120)}…` : name}
    </span>
  );
}

function List({ items, names }: { items: Json[]; names: Names }) {
  if (items.length === 0) {
    return <span className="text-muted-foreground">none</span>;
  }
  if (isTable(items)) return <Rows rows={items} names={names} />;
  return (
    <ul className="flex min-w-0 flex-col gap-2">
      {items.map((item, index) => (
        <li
          key={index}
          className={
            isFields(item)
              ? "min-w-0 rounded-lg border bg-background p-3"
              : "min-w-0 border-l-2 pl-3"
          }
        >
          <Value value={item} names={names} />
        </li>
      ))}
    </ul>
  );
}

function Card({ fields, names }: { fields: Fields; names: Names }) {
  const heading = HEADINGS.find((key) => typeof fields[key] === "string");
  const number = NUMBERS.find((key) => typeof fields[key] === "string");
  const shown = [heading, number];
  const others = Object.entries(fields).filter(([key]) => !shown.includes(key));
  const empty = others.filter(([, item]) => isEmpty(item));
  const facts = others.filter(
    ([key, item]) => isShort(key, item) && !isEmpty(item),
  );
  const isTitled = Boolean(
    (heading && fields[heading]) ?? (number && fields[number]),
  );
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {isTitled && (
        <p className="font-medium break-words">
          {number && (
            <span className="font-mono text-xs text-muted-foreground">
              {String(fields[number])}{" "}
            </span>
          )}
          {heading && String(fields[heading])}
        </p>
      )}
      {facts.length > 0 && (
        <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {facts.map(([key, item]) => (
            <div key={key} className="flex gap-1">
              <dt className="text-muted-foreground">{title(key)}</dt>
              <dd className="font-medium">
                <Value value={item} field={key} names={names} />
              </dd>
            </div>
          ))}
        </dl>
      )}
      {others
        .filter(([key, item]) => !isShort(key, item))
        .map(([key, item]) => (
          <div key={key} className="flex min-w-0 flex-col gap-1">
            <span className="text-xs text-muted-foreground">
              {title(key)}
              {Array.isArray(item) && ` (${item.length})`}
            </span>
            <Value value={item} field={key} names={names} />
          </div>
        ))}
      {empty.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Left empty: {empty.map(([key]) => title(key)).join(", ")}
        </p>
      )}
    </div>
  );
}

const isEmpty = (value: Json | undefined) =>
  value === null ||
  value === undefined ||
  value === "" ||
  (Array.isArray(value) && value.length === 0);

function Rows({ rows, names }: { rows: Fields[]; names: Names }) {
  const columns = Object.keys(rows[0]!);
  return (
    <div className="min-w-0 rounded-lg border bg-background">
      <Table>
        <TableHeader>
          <TableRow>
            {columns.map((column) => (
              <TableHead key={column}>{title(column)}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row, index) => (
            <TableRow key={index}>
              {columns.map((column) => (
                <TableCell
                  key={column}
                  className="max-w-80 align-top whitespace-normal"
                >
                  <Value value={row[column]} field={column} names={names} />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Whether items have the same few fields and each fits into a cell. */
function isTable(items: Json[]): items is Fields[] {
  const first = items[0];
  if (items.length < 2 || !isFields(first)) return false;
  const columns = Object.keys(first);
  return (
    columns.length >= 2 &&
    columns.length <= MOST_COLUMNS &&
    items.every(
      (item) =>
        isFields(item) &&
        Object.keys(item).join() === columns.join() &&
        Object.entries(item).every(([key, cell]) => fitsCell(key, cell)),
    )
  );
}

const fitsCell = (key: string, cell: Json | undefined): boolean =>
  Array.isArray(cell)
    ? cell.length <= 5 && cell.every((item) => isShort(key, item))
    : isShort(key, cell, 80);

/** Whether a field fits on one line with others: a number, a word, nothing. */
function isShort(key: string, value: Json | undefined, most = 30): boolean {
  if (key === "markdown") return false;
  if (typeof value === "string") {
    return value.length <= most && !/[\n$*#]/.test(value);
  }
  if (Array.isArray(value)) return value.length === 0;
  return typeof value !== "object" || value === null;
}
