import { Alert, Box, Button, Card, IconButton, InputAdornment, TextField, Typography } from '@mui/material';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { FormEvent, useState } from 'react';
import { login } from '../api';
import { NAVY } from '../theme';

/** Decorative waves for the brand panel (no data). */
function BrandWaves() {
  return (
    <svg viewBox="0 0 600 220" preserveAspectRatio="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, width: '100%', height: 220 }} aria-hidden>
      <defs>
        <linearGradient id="lw1" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#3987e5" stopOpacity="0.45" /><stop offset="100%" stopColor="#3987e5" stopOpacity="0" /></linearGradient>
        <linearGradient id="lw2" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#199e70" stopOpacity="0.35" /><stop offset="100%" stopColor="#199e70" stopOpacity="0" /></linearGradient>
      </defs>
      <path d="M0,120 C90,60 160,170 260,110 C360,50 430,150 600,80 L600,220 L0,220 Z" fill="url(#lw1)" />
      <path d="M0,120 C90,60 160,170 260,110 C360,50 430,150 600,80" fill="none" stroke="#3987e5" strokeWidth="2.5" />
      <path d="M0,160 C120,110 200,200 320,150 C420,110 500,180 600,140 L600,220 L0,220 Z" fill="url(#lw2)" />
      <path d="M0,160 C120,110 200,200 320,150 C420,110 500,180 600,140" fill="none" stroke="#199e70" strokeWidth="2" />
    </svg>
  );
}

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await login(username.trim(), password);
      // The app re-renders on the session change and shows the dashboard.
    } catch (err) {
      setError((err as Error).message);
      setPassword('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box sx={{ minHeight: '100vh', display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1.1fr 1fr' }, bgcolor: 'background.default' }}>
      {/* Brand panel */}
      <Box sx={{ position: 'relative', overflow: 'hidden', display: { xs: 'none', md: 'flex' }, flexDirection: 'column', justifyContent: 'center',
        px: 8, py: 6, background: `radial-gradient(1200px 600px at 20% 10%, #1d2a44 0%, ${NAVY.bg} 60%)`, color: NAVY.text }}>
        <Typography variant="overline" sx={{ color: '#3987e5', fontWeight: 800, letterSpacing: 2 }}>Toucan · UAT · Read-only</Typography>
        <Typography variant="h3" fontWeight={800} sx={{ mt: 1, lineHeight: 1.15 }}>C&amp;S and Accounting<br />Monitor</Typography>
        <Typography sx={{ mt: 2, color: NAVY.muted, maxWidth: 460 }}>
          One view of what is in Clearing &amp; Settlement, whether it reached Accounting, and whether the ledgers are correct.
        </Typography>
        <Box component="ul" sx={{ mt: 3, pl: 2.5, color: NAVY.text, '& li': { mb: 1 } }}>
          <li>Transactions, files, payments and reserves from C&amp;S</li>
          <li>Postings, trial balance, adjustments and periods from Accounting</li>
          <li>Reconciliation for SMART_PAY, PAYU, ICICI, Airtel DQR and Airtel SQR</li>
          <li>Every figure traceable to its source record</li>
        </Box>
        <BrandWaves />
      </Box>

      {/* Sign-in */}
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', p: { xs: 2, sm: 4 } }}>
        <Card variant="outlined" component="form" onSubmit={submit} sx={{ width: '100%', maxWidth: 400, p: 4, borderRadius: 3 }}>
          <Box sx={{ width: 44, height: 44, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: 'primary.main', color: '#fff', mb: 2 }}>
            <LockOutlinedIcon />
          </Box>
          <Typography variant="h5" fontWeight={800}>Sign in</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>Use your monitor account. Sessions end after 8 hours of inactivity.</Typography>
          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          <TextField label="Username" fullWidth autoFocus autoComplete="username" value={username}
            onChange={(e) => setUsername(e.target.value)} sx={{ mb: 2 }} disabled={busy} />
          <TextField label="Password" fullWidth autoComplete="current-password" type={show ? 'text' : 'password'} value={password}
            onChange={(e) => setPassword(e.target.value)} disabled={busy} sx={{ mb: 3 }}
            InputProps={{ endAdornment: (
              <InputAdornment position="end">
                <IconButton aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)} edge="end">
                  {show ? <VisibilityOffIcon /> : <VisibilityIcon />}
                </IconButton>
              </InputAdornment>
            ) }} />
          <Button type="submit" variant="contained" size="large" fullWidth disabled={busy || !username || !password}>
            {busy ? 'Signing in…' : 'Sign in'}
          </Button>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 2, textAlign: 'center' }}>
            This dashboard only reads data. It never changes anything in C&amp;S or Accounting.
          </Typography>
        </Card>
      </Box>
    </Box>
  );
}
