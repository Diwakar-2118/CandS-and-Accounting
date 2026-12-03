import { Alert, Box, Card, Chip, Grid, LinearProgress, Typography } from '@mui/material';
import { useMemo, useState } from 'react';
import { get, Row } from '../api';
import { DataTable, ExportButtons, Loadable, useAsync } from '../components/Common';
import { asParams, useFilters } from '../components/FilterContext';
import { inr, Ring } from '../components/Waves';
import { colorFor, STATUS } from '../palette';
import { useIsDark } from '../theme';

interface ProcRecon {
  processor: string; priority: boolean; transactions: number; amount: number; approved: number; declined: number;
  approvalRate: number | null; settled: number; notSettled: number; paidOut: number; payoutPending: number;
  accounting: Record<string, number>; accountingConfirmedPct: number | null; reconFileConfigured: boolean;
  reconStatus: string; reconResults: Row[];
}

const pct = (a: number, b: number) => (b > 0 ? `${Math.round((1000 * a) / b) / 10}%` : '—');

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary">{label}</Typography>
      <Typography variant="body1" fontWeight={800}>{value}</Typography>
      {sub && <Typography variant="caption" color="text.secondary">{sub}</Typography>}
    </Box>
  );
}

/** Reconciliation for every processor: SMART_PAY, PAYU, ICICI, Airtel_DQR, Airtel_SQR first, then the rest. */
export default function Recon() {
  const { filters, version } = useFilters();
  const dark = useIsDark();
  const data = useAsync(() => get<ProcRecon[]>('/recon/processors', asParams(filters)), [version, JSON.stringify(filters)]);
  const [open, setOpen] = useState<string>();
  const all = data.data ?? [];
  const universe = useMemo(() => all.map((p) => p.processor), [all]);
  const notConfigured = all.filter((p) => !p.reconFileConfigured).map((p) => p.processor);
  const selected = all.find((p) => p.processor === open);

  const tableRows: Row[] = all.map((p) => ({
    processor: p.processor,
    transactions: p.transactions,
    value: inr(p.amount, false),
    approvalRate: p.approvalRate == null ? '—' : `${p.approvalRate}%`,
    settledWithScheme: `${p.settled} (${pct(p.settled, p.transactions)})`,
    paidOut: `${p.paidOut} (${pct(p.paidOut, p.transactions)})`,
    payoutPending: p.payoutPending,
    accountingConfirmed: p.accountingConfirmedPct == null ? 'not checked' : `${p.accountingConfirmedPct}%`,
    accountingIssues: (p.accounting.FAILED ?? 0) + (p.accounting.MISSING ?? 0),
    reconFile: p.reconStatus,
  }));

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1, flexWrap: 'wrap' }}>
        <Box sx={{ flex: 1 }}>
          <Typography variant="h5" fontWeight={800}>Processor reconciliation</Typography>
          <Typography variant="body2" color="text.secondary">
            For each processor: C&amp;S volume, settlement with the scheme, merchant payout, confirmation in Accounting,
            and the processor's own recon file vs C&amp;S (rule R16).
          </Typography>
        </Box>
        <ExportButtons list="recon" params={asParams(filters)} />
      </Box>
      {data.loading && <LinearProgress sx={{ mb: 2 }} />}
      {notConfigured.length > 0 && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Recon file source not configured yet for {notConfigured.join(', ')}. The C&amp;S and Accounting checks below still run;
          the file-vs-C&amp;S comparison starts once each processor's recon file location and columns are confirmed
          (<code>monitor.processor-recon.&lt;PROCESSOR&gt;</code>).
        </Alert>
      )}
      <Loadable state={data}>
        <Grid container spacing={2} sx={{ mb: 3 }}>
          {all.map((p) => {
            const color = colorFor(p.processor, universe, dark);
            const issues = (p.accounting.FAILED ?? 0) + (p.accounting.MISSING ?? 0);
            return (
              <Grid item xs={12} sm={6} lg={4} key={p.processor}>
                <Card variant="outlined" onClick={() => setOpen(open === p.processor ? undefined : p.processor)}
                  sx={{ p: 2.5, borderRadius: 3, height: '100%', cursor: 'pointer', outline: open === p.processor ? `2px solid ${color}` : 'none' }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: color, boxShadow: dark ? `0 0 8px ${color}` : 'none' }} />
                    <Typography variant="subtitle1" fontWeight={800} sx={{ flex: 1 }}>{p.processor}</Typography>
                    <Chip size="small" variant="outlined" label={p.reconStatus}
                      sx={{ borderWidth: 2, borderColor: !p.reconFileConfigured ? 'divider' : p.reconStatus.includes('differ') ? STATUS.critical : STATUS.good }} />
                  </Box>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mt: 1.5 }}>
                    <Box sx={{ flex: 1 }}>
                      <Typography variant="h5" fontWeight={800}>{inr(p.amount)}</Typography>
                      <Typography variant="body2" color="text.secondary">{p.transactions.toLocaleString('en-IN')} transactions</Typography>
                    </Box>
                    <Box sx={{ textAlign: 'center' }}>
                      <Ring value={p.accountingConfirmedPct} size={52} />
                      <Typography variant="caption" color="text.secondary" component="div">in Accounting</Typography>
                    </Box>
                  </Box>
                  {p.transactions === 0 ? (
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>No transactions for this processor in the selected period.</Typography>
                  ) : (
                    <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 1, mt: 1.5 }}>
                      <Stat label="Approved" value={p.approvalRate == null ? '—' : `${p.approvalRate}%`} sub={`${p.declined} declined`} />
                      <Stat label="Settled" value={pct(p.settled, p.transactions)} sub={`${p.notSettled} not yet`} />
                      <Stat label="Paid out" value={pct(p.paidOut, p.transactions)} sub={`${p.payoutPending} pending`} />
                      <Stat label="Acct issues" value={String(issues)} sub={`${p.accounting.NOT_CHECKED ?? 0} not checked`} />
                    </Box>
                  )}
                </Card>
              </Grid>
            );
          })}
        </Grid>
        <DataTable title="Comparison across processors" rows={tableRows} />
        {selected && (
          <DataTable title={`${selected.processor}: recon file vs C&S by day`} rows={selected.reconResults}
            columns={['outcome', 'subjectKey', 'message', 'businessDate']} />
        )}
      </Loadable>
    </Box>
  );
}
