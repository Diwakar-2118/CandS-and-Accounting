import {
  Alert, Box, Button, Card, Chip, List, ListItemButton, ListSubheader, Table, TableBody, TableCell, TableContainer,
  TableHead, TablePagination, TableRow, TextField, Tooltip, Typography,
} from '@mui/material';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { get, Row } from '../api';
import { ExportButtons, JsonDialog, Loadable, useAsync } from '../components/Common';
import { useFilters } from '../components/FilterContext';
import { STATUS } from '../palette';

interface DatasetInfo {
  dataset: string; label: string; group: string; system: string; available: boolean; error?: string;
  lastSuccessAt?: string; records: number; endpoint?: string; screen?: string; collected: boolean; perQuery: boolean; truncated: boolean;
}
interface Page { total: number; page: number; size: number; rows: Row[]; dataset: Row }

function StatusDot({ d }: { d: DatasetInfo }) {
  const [color, label] = !d.collected ? [STATUS.warning, 'Per-merchant only']
    : d.available && d.truncated ? [STATUS.warning, 'Partial']
    : d.available ? [STATUS.good, 'Available'] : d.lastSuccessAt ? [STATUS.serious, 'Last attempt failed'] : [STATUS.critical, 'Not available'];
  return (
    <Tooltip title={d.error ? `${label}: ${d.error}` : label}>
      <Box component="span" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.75 }}>
        <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: color }} />
        <Typography variant="caption" color="text.secondary">{label}</Typography>
      </Box>
    </Tooltip>
  );
}

export default function DataExplorer() {
  const { version } = useFilters();
  const [params, setParams] = useSearchParams();
  const list = useAsync(() => get<DatasetInfo[]>('/datasets'), [version]);
  const selected = params.get('dataset') ?? 'cs.transactions';
  const [q, setQ] = useState('');
  const [applied, setApplied] = useState('');
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(25);
  const [detail, setDetail] = useState<Row>();
  useEffect(() => { setPage(0); setQ(''); setApplied(''); }, [selected]);
  const data = useAsync(() => get<Page>(`/datasets/${encodeURIComponent(selected)}/records`, { q: applied, page, size }),
    [selected, applied, page, size, version]);

  const info = list.data?.find((d) => d.dataset === selected);
  const groups = useMemo(() => {
    const g: Record<string, DatasetInfo[]> = {};
    (list.data ?? []).forEach((d) => { (g[d.group] ??= []).push(d); });
    return g;
  }, [list.data]);
  const cols = useMemo(() => {
    const keys = new Set<string>();
    (data.data?.rows ?? []).forEach((r) => Object.keys(r).forEach((k) => { if (!k.startsWith('_') && k !== 'payload') keys.add(k); }));
    return Array.from(keys).slice(0, 16);
  }, [data.data]);
  const totalRecords = (list.data ?? []).reduce((a, d) => a + d.records, 0);

  return (
    <Box>
      <Typography variant="h5" fontWeight={800}>Data Explorer</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Every dataset collected from C&amp;S and Accounting{list.data ? ` · ${list.data.length} datasets · ${totalRecords.toLocaleString('en-IN')} stored records` : ''}.
        Card and account numbers are masked.
      </Typography>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '320px 1fr' }, gap: 2, alignItems: 'start' }}>
        <Card variant="outlined" sx={{ maxHeight: { md: 'calc(100vh - 170px)' }, overflowY: 'auto' }}>
          <Loadable state={list}>
            <List dense disablePadding>
              {Object.entries(groups).map(([g, ds]) => (
                <li key={g}>
                  <ul style={{ padding: 0 }}>
                    <ListSubheader sx={{ fontWeight: 800, lineHeight: '36px' }}>{g}</ListSubheader>
                    {ds.map((d) => (
                      <ListItemButton key={d.dataset} selected={d.dataset === selected}
                        onClick={() => { params.set('dataset', d.dataset); setParams(params); }} sx={{ display: 'block', py: 1 }}>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                          <Typography variant="body2" fontWeight={600}>{d.label}</Typography>
                          <Typography variant="body2" color="text.secondary">{d.records.toLocaleString('en-IN')}</Typography>
                        </Box>
                        <StatusDot d={d} />
                      </ListItemButton>
                    ))}
                  </ul>
                </li>
              ))}
            </List>
          </Loadable>
        </Card>

        <Card variant="outlined" sx={{ p: 2, minWidth: 0 }}>
          {info && (
            <Box sx={{ mb: 1.5 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                <Typography variant="h6" fontWeight={800} sx={{ flex: 1 }}>{info.label}</Typography>
                <Chip size="small" label={info.system} variant="outlined" />
                {info.perQuery && <Chip size="small" label="one record per query" variant="outlined" />}
              </Box>
              <Typography variant="caption" color="text.secondary" component="div">
                Source: {info.system} <code>{info.endpoint}</code> · screen {info.screen} · last successful refresh{' '}
                {info.lastSuccessAt ? new Date(info.lastSuccessAt).toLocaleString('en-IN') : 'never'}
              </Typography>
              {!info.available && info.error && <Alert severity={info.collected ? 'warning' : 'info'} sx={{ mt: 1 }}>{info.error}</Alert>}
            </Box>
          )}
          <Box sx={{ display: 'flex', gap: 1, mb: 1.5, alignItems: 'center', flexWrap: 'wrap' }}>
            <TextField size="small" placeholder="Search any value (RRN, MID, file name, ledger…)" value={q} sx={{ flex: 1, minWidth: 260 }}
              onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { setPage(0); setApplied(q); } }} />
            <Button variant="contained" onClick={() => { setPage(0); setApplied(q); }}>Search</Button>
            {applied && <Button onClick={() => { setQ(''); setApplied(''); setPage(0); }}>Clear</Button>}
            <ExportButtons list="dataset" params={{ key: selected, q: applied || undefined }} />
          </Box>
          <Loadable state={data}>
            {(data.data?.rows.length ?? 0) === 0 ? (
              <Typography color="text.secondary" sx={{ py: 4 }}>{applied ? 'No records match your search.' : 'No records stored for this dataset yet.'}</Typography>
            ) : (
              <>
                <TableContainer sx={{ overflowX: 'auto' }}>
                  <Table size="small" stickyHeader>
                    <TableHead><TableRow>{cols.map((c) => <TableCell key={c} sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>{c}</TableCell>)}<TableCell /></TableRow></TableHead>
                    <TableBody>
                      {data.data!.rows.map((r) => (
                        <TableRow key={String(r._recordId)} hover>
                          {cols.map((c) => <TableCell key={c} sx={{ whiteSpace: 'nowrap', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis' }}>{r[c] == null ? '' : String(r[c])}</TableCell>)}
                          <TableCell><Button size="small" onClick={() => setDetail(r)}>Details</Button></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
                <TablePagination component="div" count={data.data!.total} page={page} rowsPerPage={size}
                  onPageChange={(_, p) => setPage(p)} onRowsPerPageChange={(e) => { setSize(+e.target.value); setPage(0); }}
                  rowsPerPageOptions={[25, 50, 100, 250]} />
              </>
            )}
          </Loadable>
        </Card>
      </Box>
      <JsonDialog value={detail && { source: { system: detail._system, endpoint: detail._endpoint, recordKey: detail._recordKey, retrievedAt: detail._retrievedAt }, record: detail.payload }}
        onClose={() => setDetail(undefined)} title="Record and its source" />
    </Box>
  );
}
