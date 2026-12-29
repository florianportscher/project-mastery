import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  exactCostText,
  gatewayCostText,
  type CostLine,
} from "@/features/developer/domain/costs";

const count = new Intl.NumberFormat("en");

/** What groups of calls used and cost, by our prices and by the Gateway's. */
export function CostTable({
  label,
  lines,
}: {
  /** What a line stands for, such as "Course". */
  label: string;
  lines: CostLine[];
}) {
  return (
    <div className="rounded-xl border bg-card">
      <Table aria-label={`Cost by ${label}`}>
        <TableHeader>
          <TableRow>
            <TableHead>{label}</TableHead>
            <TableHead className="text-right">Calls</TableHead>
            <TableHead className="text-right">Tokens in</TableHead>
            <TableHead className="text-right">Tokens out</TableHead>
            <TableHead className="text-right">Our cost</TableHead>
            <TableHead className="text-right">Gateway&apos;s cost</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className="tabular-nums">
          {lines.map((line) => (
            <TableRow key={line.label}>
              <TableCell className="font-medium">{line.label}</TableCell>
              <TableCell className="text-right">
                {line.calls}
                {line.failed > 0 && (
                  <span className="text-destructive">
                    {" "}
                    ({line.failed} failed)
                  </span>
                )}
              </TableCell>
              <TableCell className="text-right">
                {count.format(line.inputTokens)}
                {line.cachedInputTokens > 0 && (
                  <span className="text-muted-foreground">
                    {" "}
                    ({count.format(line.cachedInputTokens)} cached)
                  </span>
                )}
              </TableCell>
              <TableCell className="text-right">
                {count.format(line.outputTokens)}
                {line.reasoningTokens > 0 && (
                  <span className="text-muted-foreground">
                    {" "}
                    ({count.format(line.reasoningTokens)} reasoning)
                  </span>
                )}
              </TableCell>
              <TableCell className="text-right font-medium">
                {exactCostText(line.costUsd)}
              </TableCell>
              <TableCell className="text-right text-muted-foreground">
                {gatewayCostText(line)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
