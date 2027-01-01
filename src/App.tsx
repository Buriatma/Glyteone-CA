import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  Briefcase,
  Building2,
  CheckSquare,
  Copy,
  ExternalLink,
  FileText,
  LayoutDashboard,
  LayoutGrid,
  List,
  LogOut,
  Mail,
  MessageSquare,
  Moon,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Sun,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api, openBooksWithSession, redirectToLogin, UPGRADES_URL } from './api';
import CaHelpWidget from './CaHelpWidget';

type Section = 'dashboard' | 'compliance' | 'clients' | 'team' | 'billing' | 'documents' | 'settings';
type BusinessesPeriod = 'this_month' | 'this_quarter' | 'this_fy' | 'all_time';

interface FirmInfo {
  id: number;
  name: string;
  icai_reg_number: string | null;
  gstin: string | null;
  pan: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  website: string | null;
  my_role: string;
  my_name: string;
  is_owner: boolean;
}

interface DashboardData {
  firm: FirmInfo;
  kpis: {
    total_clients: number;
    active_team: number;
    invited_team: number;
    open_tasks: number;
    overdue_tasks: number;
    review_tasks: number;
    unpaid_fees: number;
    pending_documents: number;
  };
  upcoming_deadlines: TaskRow[];
  workload: { member_id: number; full_name: string; role: string; open_tasks: number; overdue_tasks: number }[];
}

interface ClientRow {
  id: number;
  name: string;
  gst: string;
  role: string;
  sales_total: number;
  purchases_total: number;
  expenses_total: number;
  net_profit: number;
  profit_margin_pct: number;
  output_gst: number;
  input_gst: number;
  paid_gst: number;
  net_gst_payable: number;
  receivables: number;
  payables: number;
}

interface OverviewTotals {
  business_count: number;
  sales_total: number;
  purchases_total: number;
  expenses_total: number;
  net_profit: number;
  profit_margin_pct: number;
  input_gst: number;
  paid_gst: number;
  net_gst_payable: number;
  receivables: number;
  payables: number;
}

interface InviteRow {
  id: number;
  company_id: number;
  company_name: string;
  invited_by_email?: string | null;
  invited_by_name?: string | null;
  role: string;
  status: string;
  note?: string | null;
}

interface MemberRow {
  id: number;
  email: string;
  full_name: string;
  role: string;
  designation: string | null;
  phone: string | null;
  hourly_rate: number;
  status: string;
  assigned_clients_count: number;
  open_tasks_count: number;
  invite_token?: string | null;
}

interface AssignmentRow {
  id: number;
  company_id: number;
  company_name: string;
  member_id: number;
  member_name: string;
  access_level: string;
}

interface TaskRow {
  id: number;
  company_id: number | null;
  company_name: string | null;
  assigned_member_id: number | null;
  assignee_name: string | null;
  title: string;
  category: string;
  period: string | null;
  due_date: string | null;
  priority: string;
  status: string;
  arn_number: string | null;
  filed_date: string | null;
}

interface MatrixCell {
  task_id: number;
  status: string;
  due_date: string | null;
  arn_number: string | null;
  filed_date: string | null;
  assignee_name: string | null;
}

interface MatrixData {
  period: string;
  categories: string[];
  rows: {
    company_id: number;
    company_name: string;
    gst: string;
    cells: Record<string, MatrixCell | null>;
  }[];
}

interface CommentRow {
  id: number;
  author_name: string;
  body: string;
  created_at: string | null;
}

interface FeeInvoiceRow {
  id: number;
  client_name: string;
  invoice_number: string;
  description: string;
  amount: number;
  gst_rate: number;
  total_amount: number;
  issue_date: string;
  status: string;
}

interface DocRequestRow {
  id: number;
  company_name: string | null;
  title: string;
  document_type: string;
  period: string | null;
  status: string;
}

interface ActivityRow {
  id: number;
  actor_name: string | null;
  summary: string;
}

const fmtCurrency = (value: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(
    Number.isFinite(value) ? value : 0,
  );

const currentPeriod = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const todayIso = () => new Date().toISOString().slice(0, 10);

const CAT_LABELS: Record<string, string> = {
  gstr1: 'GSTR-1',
  gstr3b: 'GSTR-3B',
  tds: 'TDS',
  itr: 'ITR',
  audit: 'Audit',
  roc: 'ROC',
  other: 'Other',
};

let ssoExchangeInFlight = false;

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    localStorage.getItem('ca_theme') === 'light' || localStorage.getItem('theme') === 'light' ? 'light' : 'dark',
  );
  const [authState, setAuthState] = useState<'checking' | 'ready' | 'error'>('checking');
  const [authError, setAuthError] = useState('');
  const [section, setSection] = useState<Section>('dashboard');
  const [period, setPeriod] = useState<BusinessesPeriod>('this_fy');
  const [compliancePeriod, setCompliancePeriod] = useState(currentPeriod());
  const [clientSearch, setClientSearch] = useState('');
  const [clientView, setClientView] = useState<'grid' | 'table'>('grid');
  const [invitesModalOpen, setInvitesModalOpen] = useState(false);
  const [busyInviteId, setBusyInviteId] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [overviewTotals, setOverviewTotals] = useState<OverviewTotals | null>(null);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [invitations, setInvitations] = useState<InviteRow[]>([]);
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [matrix, setMatrix] = useState<MatrixData | null>(null);
  const [feeInvoices, setFeeInvoices] = useState<FeeInvoiceRow[]>([]);
  const [docRequests, setDocRequests] = useState<DocRequestRow[]>([]);
  const [activity, setActivity] = useState<ActivityRow[]>([]);

  // Active task modal (status, ARN, filed date, comments)
  const [activeTask, setActiveTask] = useState<TaskRow | null>(null);
  const [taskEdit, setTaskEdit] = useState({ status: 'todo', arn_number: '', filed_date: '' });
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [newComment, setNewComment] = useState('');

  // Form states
  const [memberForm, setMemberForm] = useState({ full_name: '', email: '', role: 'article', hourly_rate: '500' });
  const [assignForm, setAssignForm] = useState({ company_id: '', member_id: '', access_level: 'preparer' });
  const [taskForm, setTaskForm] = useState({
    title: '',
    company_id: '',
    category: 'gstr3b',
    period: currentPeriod(),
    due_date: todayIso(),
    priority: 'high',
  });
  const [feeForm, setFeeForm] = useState({
    client_name: '',
    invoice_number: `CA-${new Date().getFullYear()}-001`,
    description: 'Monthly GST Filing Retainer',
    amount: '10000',
    gst_rate: '18',
    issue_date: todayIso(),
  });
  const [docForm, setDocForm] = useState({
    company_id: '',
    title: 'Monthly Bank Statement',
    document_type: 'bank_statement',
    period: currentPeriod(),
    due_date: todayIso(),
  });
  const [firmForm, setFirmForm] = useState({
    name: '',
    icai_reg_number: '',
    gstin: '',
    pan: '',
    email: '',
    phone: '',
    address: '',
    website: '',
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('ca_theme', theme);
  }, [theme]);

  const showOk = (text: string) => {
    setNotice({ kind: 'ok', text });
    window.setTimeout(() => setNotice((prev) => (prev?.text === text ? null : prev)), 4000);
  };

  const showErr = (err: unknown, fallback = 'Action failed.') => {
    const axiosErr = err as {
      response?: { status?: number; data?: { detail?: string } };
      config?: { url?: string };
    };
    const detail = axiosErr?.response?.data?.detail;
    if (typeof detail === 'string') {
      setNotice({ kind: 'error', text: detail });
      return;
    }
    const status = axiosErr?.response?.status;
    const url = axiosErr?.config?.url;
    setNotice({
      kind: 'error',
      text: status ? `${fallback} (HTTP ${status}${url ? ` on ${url}` : ''})` : fallback,
    });
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      // Load dashboard first so first-time CA firm provisioning completes
      // before firing the remaining requests in parallel.
      const dashRes = await api.get<DashboardData>('/ca-firm/dashboard');
      const [bizRes, invRes, memRes, asgRes, taskRes, matRes, feeRes, docRes, actRes] =
        await Promise.all([
          api
            .get<{ businesses?: ClientRow[]; totals?: OverviewTotals }>('/businesses/overview', {
              params: { period },
            })
            .catch(() => ({ data: { businesses: [], totals: undefined } })),
          api.get<InviteRow[]>('/businesses/invitations').catch(() => ({ data: [] })),
          api.get<MemberRow[]>('/ca-firm/members'),
          api.get<AssignmentRow[]>('/ca-firm/assignments'),
          api.get<TaskRow[]>('/ca-firm/tasks'),
          api.get<MatrixData>('/ca-firm/compliance-matrix', { params: { period: compliancePeriod } }),
          api.get<FeeInvoiceRow[]>('/ca-firm/fee-invoices').catch(() => ({ data: [] })),
          api.get<DocRequestRow[]>('/ca-firm/document-requests'),
          api.get<ActivityRow[]>('/ca-firm/activity'),
        ]);

      setDashboard(dashRes.data);
      const f = dashRes.data.firm;
      setFirmForm({
        name: f.name || '',
        icai_reg_number: f.icai_reg_number || '',
        gstin: f.gstin || '',
        pan: f.pan || '',
        email: f.email || '',
        phone: f.phone || '',
        address: f.address || '',
        website: f.website || '',
      });
      setClients(bizRes.data.businesses ?? []);
      setOverviewTotals(bizRes.data.totals ?? null);
      setInvitations(Array.isArray(invRes.data) ? invRes.data : []);
      setMembers(memRes.data);
      setAssignments(asgRes.data);
      setTasks(taskRes.data);
      setMatrix(matRes.data);
      setFeeInvoices(Array.isArray(feeRes.data) ? feeRes.data : []);
      setDocRequests(docRes.data);
      setActivity(actRes.data);
    } catch (err) {
      showErr(err, 'Could not load CA firm data.');
    } finally {
      setLoading(false);
    }
  }, [period, compliancePeriod]);

  // Handle SSO handoff & optional staff invite token (?invite=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const inviteToken = params.get('invite');

    const tryAcceptInvite = async (tok: string | null) => {
      if (!tok) return;
      try {
        await api.post(`/ca-firm/invite-accept/${tok}`);
        showOk('You have joined the CA firm team!');
      } catch {
        // Ignore if already accepted or belongs to a different account
      }
      window.history.replaceState(null, '', '/');
    };

    if (ssoExchangeInFlight) {
      return;
    }

    if (window.location.pathname === '/auth/sso' && code) {
      ssoExchangeInFlight = true;
      window.history.replaceState(null, '', inviteToken ? `/?invite=${inviteToken}` : '/');
      api
        .post<{ access_token: string; refresh_token: string }>('/auth/sso/exchange', { code })
        .then(async (res) => {
          localStorage.setItem('ca_token', res.data.access_token);
          localStorage.setItem('ca_refresh_token', res.data.refresh_token);
          await tryAcceptInvite(inviteToken);
          ssoExchangeInFlight = false;
          setAuthState('ready');
          await loadAll();
        })
        .catch((err) => {
          ssoExchangeInFlight = false;
          localStorage.removeItem('ca_token');
          localStorage.removeItem('ca_refresh_token');
          const rawDetail = err?.response?.data?.detail;
          if (
            rawDetail &&
            typeof rawDetail === 'object' &&
            rawDetail.code === 'phone_verification_required' &&
            rawDetail.verify_url
          ) {
            const target = new URL(String(rawDetail.verify_url));
            target.searchParams.set('app', 'ca');
            window.location.assign(target.toString());
            return;
          }
          const status = err?.response?.status as number | undefined;
          const isAuthRejection = status === 400 || status === 401 || status === 403;
          if (isAuthRejection && redirectToLogin()) {
            return;
          }
          const detail =
            (typeof rawDetail === 'string' ? rawDetail : rawDetail?.message) ||
            (status
              ? `Could not complete sign-in (HTTP ${status}).`
              : 'Could not reach the API server. Please check CORS and API configuration.');
          setAuthError(String(detail));
          setAuthState('error');
        });
      return;
    }

    const token = localStorage.getItem('ca_token');
    if (!token) {
      if (redirectToLogin()) {
        return;
      }
      setAuthState('error');
      setAuthError('Please sign in through GlyteOne to open your CA Firm Portal.');
      return;
    }
    setAuthState('ready');
    void (async () => {
      await tryAcceptInvite(inviteToken);
      await loadAll();
    })();
  }, [loadAll]);

  const openTaskModal = async (task: TaskRow) => {
    setActiveTask(task);
    setTaskEdit({
      status: task.status,
      arn_number: task.arn_number || '',
      filed_date: task.filed_date || '',
    });
    setNewComment('');
    try {
      const res = await api.get<CommentRow[]>(`/ca-firm/tasks/${task.id}/comments`);
      setComments(res.data);
    } catch {
      setComments([]);
    }
  };

  const handleSaveTaskModal = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeTask) return;
    const prevTasks = tasks;
    const taskId = activeTask.id;
    const optimisticPatch = {
      status: taskEdit.status,
      arn_number: taskEdit.arn_number || null,
      filed_date: taskEdit.filed_date || null,
    };
    setTasks((current) =>
      current.map((t) => (t.id === taskId ? { ...t, ...optimisticPatch } : t)),
    );
    setActiveTask(null);
    try {
      await api.put(`/ca-firm/tasks/${taskId}`, optimisticPatch);
      showOk('Filing updated.');
      await loadAll();
    } catch (err) {
      setTasks(prevTasks);
      setActiveTask(activeTask);
      showErr(err, 'Could not update filing.');
    }
  };

  const handleAddComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeTask || !newComment.trim()) return;
    try {
      const res = await api.post<CommentRow>(`/ca-firm/tasks/${activeTask.id}/comments`, {
        body: newComment.trim(),
      });
      setComments((prev) => [...prev, res.data]);
      setNewComment('');
    } catch (err) {
      showErr(err, 'Could not post comment.');
    }
  };

  const handleRespondInvite = async (id: number, action: 'accept' | 'decline') => {
    setBusyInviteId(id);
    try {
      const res = await api.post<{ company_name?: string; role?: string }>(
        `/businesses/invitations/${id}/${action}`,
      );
      showOk(
        action === 'accept'
          ? `Accepted access to ${res.data?.company_name || 'business'}${res.data?.role ? ` as ${res.data.role}` : ''}.`
          : 'Invitation declined.',
      );
      await loadAll();
    } catch (err) {
      showErr(err, `Could not ${action} invitation.`);
    } finally {
      setBusyInviteId(null);
    }
  };

  const handleAutoCompliance = async () => {
    try {
      const res = await api.post<{ created: number; skipped: number }>(
        '/ca-firm/tasks/auto-generate-compliance',
        { period: compliancePeriod },
      );
      showOk(`Generated ${res.data.created} compliance tasks for ${compliancePeriod} (${res.data.skipped} already existed).`);
      await loadAll();
    } catch (err) {
      showErr(err, 'Could not generate compliance tasks.');
    }
  };

  const handleAddMember = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/ca-firm/members', {
        full_name: memberForm.full_name,
        email: memberForm.email,
        role: memberForm.role,
        hourly_rate: Number(memberForm.hourly_rate) || 0,
      });
      setMemberForm({ full_name: '', email: '', role: 'article', hourly_rate: '500' });
      showOk('Team member added! Use Copy Invite Link to send their onboarding link.');
      await loadAll();
    } catch (err) {
      showErr(err, 'Could not add team member.');
    }
  };

  const handleCopyInviteLink = async (token?: string | null) => {
    if (!token) return;
    const link = `${window.location.origin}/?invite=${token}`;
    try {
      await navigator.clipboard.writeText(link);
      showOk('Invite link copied to clipboard.');
    } catch {
      showOk(link);
    }
  };

  const handleUpdateMember = async (id: number, patch: Partial<{ role: string; status: string }>) => {
    try {
      await api.put(`/ca-firm/members/${id}`, patch);
      showOk('Team member updated.');
      await loadAll();
    } catch (err) {
      showErr(err, 'Could not update member.');
    }
  };

  const handleRemoveMember = async (id: number) => {
    try {
      await api.delete(`/ca-firm/members/${id}`);
      showOk('Team member removed.');
      await loadAll();
    } catch (err) {
      showErr(err, 'Could not remove member.');
    }
  };

  const handleAssignClient = async (e: FormEvent) => {
    e.preventDefault();
    if (!assignForm.company_id || !assignForm.member_id) return;
    try {
      await api.post('/ca-firm/assignments', {
        company_id: Number(assignForm.company_id),
        member_id: Number(assignForm.member_id),
        access_level: assignForm.access_level,
      });
      setAssignForm({ company_id: '', member_id: '', access_level: 'preparer' });
      showOk('Client assigned.');
      await loadAll();
    } catch (err) {
      showErr(err, 'Could not assign client.');
    }
  };

  const handleCreateTask = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/ca-firm/tasks', {
        ...taskForm,
        company_id: taskForm.company_id ? Number(taskForm.company_id) : null,
      });
      setTaskForm((p) => ({ ...p, title: '' }));
      showOk('Task created.');
      await loadAll();
    } catch (err) {
      showErr(err, 'Could not create task.');
    }
  };

  const handleAddFee = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/ca-firm/fee-invoices', {
        ...feeForm,
        amount: Number(feeForm.amount) || 0,
        gst_rate: Number(feeForm.gst_rate) || 18,
      });
      showOk('Fee invoice issued.');
      await loadAll();
    } catch (err) {
      showErr(err, 'Could not issue fee invoice.');
    }
  };

  const handleAddDoc = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/ca-firm/document-requests', {
        ...docForm,
        company_id: docForm.company_id ? Number(docForm.company_id) : null,
      });
      showOk('Document request created.');
      await loadAll();
    } catch (err) {
      showErr(err, 'Could not create document request.');
    }
  };

  const handleSaveFirm = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.put('/ca-firm/settings', firmForm);
      showOk('Firm settings saved.');
      await loadAll();
    } catch (err) {
      showErr(err, 'Could not save firm settings.');
    }
  };

  if (authState === 'checking') {
    return (
      <div className="ca-auth-center">
        <div className="ca-auth-card">
          <img className="ca-brand__logo ca-brand__logo--lg" src="/logo.webp" alt="GlyteTech-ERP" />
          <h2>Opening CA Firm Portal…</h2>
          <p className="ca-kpi-hint">Verifying your GlyteOne session securely.</p>
        </div>
      </div>
    );
  }

  if (authState === 'error') {
    return (
      <div className="ca-auth-center">
        <div className="ca-auth-card">
          <img className="ca-brand__logo ca-brand__logo--lg" src="/logo.webp" alt="GlyteTech-ERP" />
          <h2>Sign in required</h2>
          <p className="ca-kpi-hint">{authError}</p>
          <button type="button" className="ca-btn ca-btn--primary" onClick={redirectToLogin}>
            Sign in with GlyteOne
          </button>
        </div>
      </div>
    );
  }

  const firm = dashboard?.firm;
  const kpis = dashboard?.kpis;
  const pendingInvitations = invitations.filter((i) => i.status === 'pending');
  const pendingInvitesCount = pendingInvitations.length;
  const isManager = firm?.my_role === 'partner' || firm?.my_role === 'manager';
  const isPartner = firm?.my_role === 'partner';
  const filteredClients = clients.filter((c) => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return true;
    return c.name.toLowerCase().includes(q) || (c.gst || '').toLowerCase().includes(q);
  });

  const navItems: { id: Section; label: string; icon: typeof LayoutDashboard; badge?: number }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'compliance', label: 'Compliance Matrix', icon: CheckSquare, badge: kpis?.open_tasks || undefined },
    { id: 'clients', label: 'Clients', icon: Building2, badge: clients.length || undefined },
    { id: 'team', label: 'Team & Staff', icon: Users, badge: members.length || undefined },
    { id: 'documents', label: 'Doc Requests', icon: FileText, badge: kpis?.pending_documents || undefined },
    { id: 'billing', label: 'Fee Billing', icon: Receipt },
    { id: 'settings', label: 'Firm Settings', icon: Settings },
  ];

  const renderMatrixTable = (limit?: number) => {
    const rows = limit ? (matrix?.rows ?? []).slice(0, limit) : (matrix?.rows ?? []);
    const cats = matrix?.categories ?? ['gstr1', 'gstr3b', 'tds', 'itr', 'audit'];
    if (rows.length === 0) {
      return <div className="ca-empty">No clients linked yet. Accept an owner invitation from the top-bar Invitations button.</div>;
    }
    return (
      <div className="ca-table-wrap">
        <table className="ca-table">
          <thead>
            <tr>
              <th>Client</th>
              {cats.map((cat) => (
                <th key={cat}>{CAT_LABELS[cat] || cat}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.company_id}>
                <td>
                  <strong>{r.company_name}</strong>
                  <div className="ca-kpi-hint">{r.gst || 'Unregistered'}</div>
                </td>
                {cats.map((cat) => {
                  const cell = r.cells[cat];
                  if (!cell) {
                    return <td key={cat}><span className="ca-kpi-hint">—</span></td>;
                  }
                  const found = tasks.find((t) => t.id === cell.task_id);
                  return (
                    <td key={cat}>
                      <button
                        type="button"
                        className={`ca-matrix-cell ca-matrix-cell--${cell.status}`}
                        onClick={() => found && void openTaskModal(found)}
                      >
                        <span>{cell.status.replace('_', ' ')}</span>
                        <span className="ca-matrix-cell__meta">
                          {cell.arn_number ? `ARN: ${cell.arn_number}` : cell.due_date || ''}
                        </span>
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="ca-shell">
      <aside className="ca-sidebar">
        <div className="ca-brand">
          <img className="ca-brand__logo" src="/logo.webp" alt="GlyteTech-ERP" />
          <div>
            <div className="ca-brand__title">{firm?.name || 'GlyteOne CA'}</div>
            <div className="ca-brand__sub">{firm?.my_role ? firm.my_role.toUpperCase() : 'PRACTICE PORTAL'}</div>
          </div>
        </div>

        <nav className="ca-nav" aria-label="CA firm navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`ca-nav__btn${section === item.id ? ' ca-nav__btn--active' : ''}`}
                onClick={() => setSection(item.id)}
              >
                <span className="ca-nav__btn-left">
                  <Icon size={16} />
                  <span>{item.label}</span>
                </span>
                {item.badge ? <span className="ca-badge ca-badge--accent">{item.badge}</span> : null}
              </button>
            );
          })}
        </nav>

        <div className="ca-sidebar__footer">
          <button
            type="button"
            className="ca-btn"
            onClick={() => {
              void openBooksWithSession().catch((err) => showErr(err, 'Could not open Books right now.'));
            }}
          >
            <Briefcase size={15} />
            <span>Open Books</span>
            <ExternalLink size={13} />
          </button>
          <button
            type="button"
            className="ca-btn"
            onClick={() => {
              localStorage.removeItem('ca_token');
              localStorage.removeItem('ca_refresh_token');
              redirectToLogin();
            }}
          >
            <LogOut size={15} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <div className="ca-main">
        <CaBroadcastBanner />
        <header className="ca-topbar">
          <div className="ca-topbar__title">{navItems.find((n) => n.id === section)?.label}</div>
          <div className="ca-topbar__actions">
            {section === 'clients' && (
              <div className="ca-period-group" role="group" aria-label="Reporting period">
                {(
                  [
                    ['this_month', 'Month'],
                    ['this_quarter', 'Quarter'],
                    ['this_fy', 'FY'],
                    ['all_time', 'All'],
                  ] as [BusinessesPeriod, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    className={`ca-period-btn${period === key ? ' ca-period-btn--active' : ''}`}
                    onClick={() => setPeriod(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            <a
              href={UPGRADES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="ca-btn ca-btn--sm"
              title="View subscription plans & upgrade"
            >
              <Sparkles size={14} />
              <span>See plans</span>
            </a>
            <button
              type="button"
              className={`ca-invite-pill${pendingInvitesCount > 0 ? ' ca-invite-pill--active' : ''}`}
              onClick={() => setInvitesModalOpen(true)}
            >
              <Mail size={14} />
              <span>Invitations</span>
              {pendingInvitesCount > 0 && <span className="ca-badge ca-badge--accent">{pendingInvitesCount}</span>}
            </button>
            <button type="button" className="ca-btn ca-btn--sm" onClick={() => void loadAll()} disabled={loading}>
              <RefreshCw size={14} />
              <span>{loading ? 'Refreshing…' : 'Refresh'}</span>
            </button>
            <button
              type="button"
              className="ca-btn ca-btn--sm"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
            </button>
          </div>
        </header>

        <main className="ca-content">
          {notice && (
            <div className={`ca-notice ${notice.kind === 'error' ? 'ca-notice--error' : 'ca-notice--ok'}`}>
              {notice.text}
            </div>
          )}

          {section === 'dashboard' && (
            <>
              <div className="ca-grid-4">
                <div className="ca-card">
                  <span className="ca-kpi-label">Active Clients</span>
                  <span className="ca-kpi-value">{kpis?.total_clients ?? clients.length}</span>
                  <span className="ca-kpi-hint">{pendingInvitesCount} pending invitations</span>
                </div>
                <div className="ca-card">
                  <span className="ca-kpi-label">Open Filings</span>
                  <span className="ca-kpi-value">{kpis?.open_tasks ?? 0}</span>
                  <span className="ca-kpi-hint">{kpis?.review_tasks ?? 0} awaiting review</span>
                </div>
                <div className="ca-card">
                  <span className="ca-kpi-label">Overdue Tasks</span>
                  <span className={`ca-kpi-value ${(kpis?.overdue_tasks ?? 0) > 0 ? 'ca-text-danger' : ''}`}>
                    {kpis?.overdue_tasks ?? 0}
                  </span>
                  <span className="ca-kpi-hint">{kpis?.pending_documents ?? 0} doc requests pending</span>
                </div>
                <div className="ca-card">
                  <span className="ca-kpi-label">Unpaid Firm Fees</span>
                  <span className="ca-kpi-value ca-text-warn">{fmtCurrency(kpis?.unpaid_fees ?? 0)}</span>
                  <span className="ca-kpi-hint">{kpis?.active_team ?? 0} active team members</span>
                </div>
              </div>

              {(() => {
                const activeClients = kpis?.total_clients ?? clients.length;
                const firmSlug = (dashboard?.firm?.name || 'FIRM')
                  .toUpperCase()
                  .replace(/[^A-Z0-9]+/g, '_')
                  .replace(/^_|_$/g, '')
                  .slice(0, 14) || 'FIRM';
                const referralCode = `CA_REF_${firmSlug}`;
                const tier =
                  activeClients >= 25
                    ? { name: 'Platinum Partner', comm: '20%', nextLabel: 'Max tier reached', nextTarget: 25, pct: 100 }
                    : activeClients >= 10
                      ? { name: 'Gold Partner', comm: '15%', nextLabel: `${25 - activeClients} more to Platinum (20%)`, nextTarget: 25, pct: Math.round((activeClients / 25) * 100) }
                      : activeClients >= 3
                        ? { name: 'Silver Partner', comm: '10%', nextLabel: `${10 - activeClients} more to Gold (15%)`, nextTarget: 10, pct: Math.round((activeClients / 10) * 100) }
                        : { name: 'CA Practice (Free)', comm: '0%', nextLabel: `${3 - activeClients} more to Silver (10% credit)`, nextTarget: 3, pct: Math.round((activeClients / 3) * 100) };
                const referralUrl = `${UPGRADES_URL}?promo=${encodeURIComponent(referralCode)}`;
                const waText = `Switch your GST billing & books to GlyteOne Books — use our CA partner code ${referralCode} at checkout so we can collaborate live: ${referralUrl}`;
                const estMonthlyComm = activeClients * 399 * (activeClients >= 25 ? 0.2 : activeClients >= 10 ? 0.15 : activeClients >= 3 ? 0.1 : 0);

                return (
                  <div className="ca-card">
                    <div className="ca-card__header">
                      <div>
                        <span className="ca-badge ca-badge--ok">100% Free for CAs · Partner Program</span>
                        <h3 className="ca-card__title" style={{ marginTop: 6 }}>
                          {tier.name} · {activeClients} connected client{activeClients === 1 ? '' : 's'}
                        </h3>
                        <span className="ca-kpi-hint">
                          Commission rate: <strong>{tier.comm}</strong> · Est. monthly on Pro referrals: <strong>{fmtCurrency(Math.round(estMonthlyComm))}</strong> · {tier.nextLabel}
                        </span>
                      </div>
                      <div className="ca-topbar__actions">
                        <button
                          type="button"
                          className="ca-btn ca-btn--sm"
                          onClick={() => {
                            void navigator.clipboard?.writeText(referralCode);
                            showOk(`Copied partner code ${referralCode}`);
                          }}
                        >
                          <Copy size={14} /> {referralCode}
                        </button>
                        <a
                          href={`https://wa.me/?text=${encodeURIComponent(waText)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ca-btn ca-btn--sm ca-btn--primary"
                        >
                          <MessageSquare size={14} /> Share on WhatsApp
                        </a>
                      </div>
                    </div>
                    <div
                      style={{
                        height: 8,
                        borderRadius: 999,
                        overflow: 'hidden',
                        background: 'var(--border, rgba(148,163,184,0.22))',
                        marginTop: 8,
                      }}
                    >
                      <div
                        style={{
                          height: '100%',
                          width: `${Math.min(100, Math.max(4, tier.pct))}%`,
                          background: 'var(--accent, #10b981)',
                          transition: 'width 300ms ease',
                        }}
                      />
                    </div>
                    <span className="ca-kpi-hint" style={{ display: 'block', marginTop: 6 }}>
                      Clients enter <code>{referralCode}</code> at checkout. Paid commissions &amp; payouts sync directly from GlyteOne Admin.
                    </span>
                  </div>
                );
              })()}

              <div className="ca-card">
                <div className="ca-card__header">
                  <div>
                    <h3 className="ca-card__title">Compliance Matrix ({compliancePeriod})</h3>
                    <span className="ca-kpi-hint">Click any cell to update status, add ARN #, or leave a review comment.</span>
                  </div>
                  <div className="ca-topbar__actions">
                    <button type="button" className="ca-btn ca-btn--sm" onClick={() => setSection('compliance')}>
                      Open full matrix
                    </button>
                    {isManager && (
                      <button type="button" className="ca-btn ca-btn--sm ca-btn--primary" onClick={handleAutoCompliance}>
                        <Plus size={14} /> Generate {compliancePeriod} GST/TDS
                      </button>
                    )}
                  </div>
                </div>
                {renderMatrixTable(6)}
              </div>

              <div className="ca-grid-2">
                <div className="ca-card">
                  <h3 className="ca-card__title">Upcoming Deadlines (14 days)</h3>
                  {(dashboard?.upcoming_deadlines?.length ?? 0) === 0 ? (
                    <div className="ca-empty">No upcoming deadlines in the next 14 days.</div>
                  ) : (
                    <div className="ca-table-wrap">
                      <table className="ca-table">
                        <thead>
                          <tr><th>Task</th><th>Client</th><th>Due</th><th>Status</th></tr>
                        </thead>
                        <tbody>
                          {dashboard!.upcoming_deadlines.map((t) => (
                            <tr key={t.id} onClick={() => void openTaskModal(t)} style={{ cursor: 'pointer' }}>
                              <td>{t.title}</td>
                              <td>{t.company_name || '—'}</td>
                              <td>{t.due_date || '—'}</td>
                              <td><span className="ca-badge ca-badge--warn">{t.status}</span></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="ca-card">
                  <h3 className="ca-card__title">Staff Workload</h3>
                  {(dashboard?.workload?.length ?? 0) === 0 ? (
                    <div className="ca-empty">Add employees in Team &amp; Staff to track workload.</div>
                  ) : (
                    dashboard!.workload.map((w) => {
                      const pct = Math.min(100, (w.open_tasks / 10) * 100);
                      return (
                        <div key={w.member_id}>
                          <div className="ca-card__header">
                            <span>{w.full_name} <span className="ca-badge">{w.role}</span></span>
                            <span className="ca-kpi-hint">
                              {w.open_tasks} open{w.overdue_tasks ? ` · ${w.overdue_tasks} overdue` : ''}
                            </span>
                          </div>
                          <div className="ca-bar">
                            <div className="ca-bar__fill" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </>
          )}

          {section === 'compliance' && (
            <>
              <div className="ca-card">
                <div className="ca-card__header">
                  <div>
                    <h3 className="ca-card__title">Client × Month Compliance Matrix</h3>
                    <span className="ca-kpi-hint">Click any cell to mark status, save ARN &amp; filing date, or add comments.</span>
                  </div>
                  <div className="ca-topbar__actions">
                    <input
                      className="ca-input"
                      type="month"
                      value={compliancePeriod}
                      onChange={(e) => setCompliancePeriod(e.target.value)}
                      style={{ width: 155 }}
                    />
                    {isManager && (
                      <button type="button" className="ca-btn ca-btn--primary ca-btn--sm" onClick={handleAutoCompliance}>
                        <Plus size={14} /> Generate GST/TDS
                      </button>
                    )}
                  </div>
                </div>
                {renderMatrixTable()}
              </div>

              <div className="ca-card">
                <h3 className="ca-card__title">Add Custom Compliance Task</h3>
                <form className="ca-form-row" onSubmit={handleCreateTask}>
                  <div className="ca-field">
                    <label>Title</label>
                    <input className="ca-input" required value={taskForm.title} onChange={(e) => setTaskForm((p) => ({ ...p, title: e.target.value }))} placeholder="ITR Filing FY 25-26" />
                  </div>
                  <div className="ca-field">
                    <label>Category</label>
                    <select className="ca-select" value={taskForm.category} onChange={(e) => setTaskForm((p) => ({ ...p, category: e.target.value }))}>
                      {Object.entries(CAT_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                    </select>
                  </div>
                  <div className="ca-field">
                    <label>Client</label>
                    <select className="ca-select" value={taskForm.company_id} onChange={(e) => setTaskForm((p) => ({ ...p, company_id: e.target.value }))}>
                      <option value="">Internal / None</option>
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="ca-field">
                    <label>Due Date</label>
                    <input className="ca-input" type="date" value={taskForm.due_date} onChange={(e) => setTaskForm((p) => ({ ...p, due_date: e.target.value }))} />
                  </div>
                  <button type="submit" className="ca-btn ca-btn--primary"><Plus size={14} /> Add</button>
                </form>
              </div>
            </>
          )}

          {section === 'clients' && (
            <>
              <div className="ca-grid-4">
                <div className="ca-card">
                  <span className="ca-kpi-label">Portfolio Sales</span>
                  <span className="ca-kpi-value">{fmtCurrency(overviewTotals?.sales_total ?? 0)}</span>
                </div>
                <div className="ca-card">
                  <span className="ca-kpi-label">Portfolio Purchases</span>
                  <span className="ca-kpi-value">{fmtCurrency(overviewTotals?.purchases_total ?? 0)}</span>
                </div>
                <div className="ca-card">
                  <span className="ca-kpi-label">Net Profit</span>
                  <span className={`ca-kpi-value ${(overviewTotals?.net_profit ?? 0) >= 0 ? 'ca-text-good' : 'ca-text-danger'}`}>
                    {fmtCurrency(overviewTotals?.net_profit ?? 0)}
                  </span>
                </div>
                <div className="ca-card">
                  <span className="ca-kpi-label">Net GST Payable</span>
                  <span className="ca-kpi-value ca-text-warn">{fmtCurrency(overviewTotals?.net_gst_payable ?? 0)}</span>
                </div>
              </div>

              <div className="ca-card">
                <div className="ca-card__header">
                  <h3 className="ca-card__title">Client Businesses ({filteredClients.length})</h3>
                  <div className="ca-topbar__actions">
                    <div className="ca-search-wrap">
                      <Search size={14} className="ca-search-icon" />
                      <input className="ca-search-input" placeholder="Search business or GSTIN…" value={clientSearch} onChange={(e) => setClientSearch(e.target.value)} />
                    </div>
                    <div className="ca-period-group" role="group" aria-label="View mode">
                      <button type="button" className={`ca-period-btn${clientView === 'grid' ? ' ca-period-btn--active' : ''}`} onClick={() => setClientView('grid')} aria-label="Card view"><LayoutGrid size={14} /></button>
                      <button type="button" className={`ca-period-btn${clientView === 'table' ? ' ca-period-btn--active' : ''}`} onClick={() => setClientView('table')} aria-label="Table view"><List size={14} /></button>
                    </div>
                  </div>
                </div>

                {filteredClients.length === 0 ? (
                  <div className="ca-empty">No client businesses found. Accept an invitation from the top-bar Invitations button.</div>
                ) : clientView === 'grid' ? (
                  <div className="ca-client-grid">
                    {filteredClients.map((c) => (
                      <div key={c.id} className="ca-client-card">
                        <div className="ca-card__header">
                          <div>
                            <strong>{c.name}</strong>
                            <div className="ca-kpi-hint">{c.gst || 'Unregistered / Non-GST'}</div>
                          </div>
                          <span className="ca-badge ca-badge--accent">{c.role}</span>
                        </div>
                        <div className="ca-client-card__stats">
                          <div className="ca-client-stat"><div className="ca-client-stat__k">Sales</div><div className="ca-client-stat__v">{fmtCurrency(c.sales_total)}</div></div>
                          <div className="ca-client-stat"><div className="ca-client-stat__k">Purchases</div><div className="ca-client-stat__v">{fmtCurrency(c.purchases_total)}</div></div>
                          <div className="ca-client-stat"><div className="ca-client-stat__k">Net Profit</div><div className={`ca-client-stat__v ${c.net_profit >= 0 ? 'ca-text-good' : 'ca-text-danger'}`}>{fmtCurrency(c.net_profit)}</div></div>
                          <div className="ca-client-stat"><div className="ca-client-stat__k">GST Payable</div><div className="ca-client-stat__v ca-text-warn">{fmtCurrency(c.net_gst_payable)}</div></div>
                        </div>
                        <div className="ca-card__header">
                          <span className="ca-kpi-hint">Rec: {fmtCurrency(c.receivables)} · Pay: {fmtCurrency(c.payables)}</span>
                          <button type="button" className="ca-btn ca-btn--sm ca-btn--primary" onClick={() => void openBooksWithSession(c.id).catch((err) => showErr(err, 'Could not open client in Books.'))}>
                            Open <ExternalLink size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="ca-table-wrap">
                    <table className="ca-table">
                      <thead>
                        <tr><th>Business</th><th>GSTIN</th><th>Sales</th><th>Purchases</th><th>Net Profit</th><th>GST Payable</th><th>Books</th></tr>
                      </thead>
                      <tbody>
                        {filteredClients.map((c) => (
                          <tr key={c.id}>
                            <td><strong>{c.name}</strong></td>
                            <td>{c.gst || 'Unregistered'}</td>
                            <td>{fmtCurrency(c.sales_total)}</td>
                            <td>{fmtCurrency(c.purchases_total)}</td>
                            <td className={c.net_profit >= 0 ? 'ca-text-good' : 'ca-text-danger'}>{fmtCurrency(c.net_profit)}</td>
                            <td className="ca-text-warn">{fmtCurrency(c.net_gst_payable)}</td>
                            <td>
                              <button type="button" className="ca-btn ca-btn--sm" onClick={() => void openBooksWithSession(c.id).catch((err) => showErr(err, 'Could not open client in Books.'))}>
                                Open <ExternalLink size={12} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {isManager && clients.length > 0 && members.length > 0 && (
                  <>
                    <h4 className="ca-card__title">Assign Staff to Client</h4>
                    <form className="ca-form-row" onSubmit={handleAssignClient}>
                      <div className="ca-field">
                        <label>Client</label>
                        <select className="ca-select" value={assignForm.company_id} onChange={(e) => setAssignForm((p) => ({ ...p, company_id: e.target.value }))} required>
                          <option value="">Select client…</option>
                          {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      </div>
                      <div className="ca-field">
                        <label>Employee</label>
                        <select className="ca-select" value={assignForm.member_id} onChange={(e) => setAssignForm((p) => ({ ...p, member_id: e.target.value }))} required>
                          <option value="">Select employee…</option>
                          {members.map((m) => <option key={m.id} value={m.id}>{m.full_name} ({m.role})</option>)}
                        </select>
                      </div>
                      <div className="ca-field">
                        <label>Access</label>
                        <select className="ca-select" value={assignForm.access_level} onChange={(e) => setAssignForm((p) => ({ ...p, access_level: e.target.value }))}>
                          <option value="viewer">Viewer</option>
                          <option value="preparer">Preparer</option>
                          <option value="reviewer">Reviewer</option>
                        </select>
                      </div>
                      <button type="submit" className="ca-btn ca-btn--primary">Assign</button>
                    </form>
                  </>
                )}

                {assignments.length > 0 && (
                  <div className="ca-table-wrap">
                    <table className="ca-table">
                      <thead><tr><th>Client</th><th>Employee</th><th>Access</th>{isManager && <th>Action</th>}</tr></thead>
                      <tbody>
                        {assignments.map((a) => (
                          <tr key={a.id}>
                            <td>{a.company_name}</td>
                            <td>{a.member_name}</td>
                            <td><span className="ca-badge ca-badge--info">{a.access_level}</span></td>
                            {isManager && (
                              <td>
                                <button type="button" className="ca-btn ca-btn--sm ca-btn--danger" onClick={async () => { await api.delete(`/ca-firm/assignments/${a.id}`); await loadAll(); }}>
                                  <Trash2 size={12} /> Remove
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}

          {section === 'team' && (
            <div className="ca-card">
              <div className="ca-card__header">
                <h3 className="ca-card__title">Team &amp; Staff Invitations</h3>
                <span className="ca-kpi-hint">Invite employees, copy their onboarding link, or manage roles &amp; access.</span>
              </div>
              {isManager && (
                <form className="ca-form-row" onSubmit={handleAddMember}>
                  <div className="ca-field">
                    <label>Full name</label>
                    <input className="ca-input" required value={memberForm.full_name} onChange={(e) => setMemberForm((p) => ({ ...p, full_name: e.target.value }))} placeholder="Riya Sharma" />
                  </div>
                  <div className="ca-field">
                    <label>Email</label>
                    <input className="ca-input" type="email" required value={memberForm.email} onChange={(e) => setMemberForm((p) => ({ ...p, email: e.target.value }))} placeholder="riya@firm.com" />
                  </div>
                  <div className="ca-field">
                    <label>Role</label>
                    <select className="ca-select" value={memberForm.role} onChange={(e) => setMemberForm((p) => ({ ...p, role: e.target.value }))}>
                      <option value="partner">Partner</option>
                      <option value="manager">Manager</option>
                      <option value="senior">Senior</option>
                      <option value="article">Article</option>
                      <option value="staff">Staff</option>
                    </select>
                  </div>
                  <div className="ca-field">
                    <label>Hourly rate (₹)</label>
                    <input className="ca-input" type="number" min="0" value={memberForm.hourly_rate} onChange={(e) => setMemberForm((p) => ({ ...p, hourly_rate: e.target.value }))} />
                  </div>
                  <button type="submit" className="ca-btn ca-btn--primary"><Plus size={14} /> Add Member</button>
                </form>
              )}

              <div className="ca-table-wrap">
                <table className="ca-table">
                  <thead>
                    <tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Clients / Tasks</th><th>Actions</th></tr>
                  </thead>
                  <tbody>
                    {members.map((m) => (
                      <tr key={m.id}>
                        <td><strong>{m.full_name}</strong></td>
                        <td>{m.email}</td>
                        <td>
                          {isPartner ? (
                            <select className="ca-select" value={m.role} onChange={(e) => void handleUpdateMember(m.id, { role: e.target.value })} style={{ minWidth: 110 }}>
                              <option value="partner">Partner</option>
                              <option value="manager">Manager</option>
                              <option value="senior">Senior</option>
                              <option value="article">Article</option>
                              <option value="staff">Staff</option>
                            </select>
                          ) : (
                            <span className="ca-badge ca-badge--info">{m.role}</span>
                          )}
                        </td>
                        <td>
                          <span className={`ca-badge ${m.status === 'active' ? 'ca-badge--accent' : m.status === 'suspended' ? 'ca-badge--danger' : 'ca-badge--warn'}`}>
                            {m.status}
                          </span>
                        </td>
                        <td>{m.assigned_clients_count} clients · {m.open_tasks_count} open</td>
                        <td>
                          <div className="ca-row-actions">
                            {m.status === 'invited' && m.invite_token && (
                              <button type="button" className="ca-btn ca-btn--sm" onClick={() => void handleCopyInviteLink(m.invite_token)}>
                                <Copy size={12} /> Copy Link
                              </button>
                            )}
                            {isPartner && m.status !== 'suspended' && (
                              <button type="button" className="ca-btn ca-btn--sm" onClick={() => void handleUpdateMember(m.id, { status: 'suspended' })}>
                                Suspend
                              </button>
                            )}
                            {isPartner && m.status === 'suspended' && (
                              <button type="button" className="ca-btn ca-btn--sm ca-btn--primary" onClick={() => void handleUpdateMember(m.id, { status: 'active' })}>
                                Reactivate
                              </button>
                            )}
                            {isPartner && (
                              <button type="button" className="ca-btn ca-btn--sm ca-btn--danger" onClick={() => void handleRemoveMember(m.id)} aria-label="Remove member">
                                <Trash2 size={12} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {section === 'billing' && (
            <div className="ca-card">
              <h3 className="ca-card__title">Firm Fee Invoices</h3>
              {isManager && (
                <form className="ca-form-row" onSubmit={handleAddFee}>
                  <div className="ca-field"><label>Client</label><input className="ca-input" required value={feeForm.client_name} onChange={(e) => setFeeForm((p) => ({ ...p, client_name: e.target.value }))} /></div>
                  <div className="ca-field"><label>Invoice #</label><input className="ca-input" required value={feeForm.invoice_number} onChange={(e) => setFeeForm((p) => ({ ...p, invoice_number: e.target.value }))} /></div>
                  <div className="ca-field"><label>Description</label><input className="ca-input" required value={feeForm.description} onChange={(e) => setFeeForm((p) => ({ ...p, description: e.target.value }))} /></div>
                  <div className="ca-field"><label>Amount (₹)</label><input className="ca-input" type="number" min="1" value={feeForm.amount} onChange={(e) => setFeeForm((p) => ({ ...p, amount: e.target.value }))} /></div>
                  <button type="submit" className="ca-btn ca-btn--primary">Issue Fee</button>
                </form>
              )}
              <div className="ca-table-wrap">
                <table className="ca-table">
                  <thead><tr><th>#</th><th>Client</th><th>Description</th><th>Total (incl. GST)</th><th>Status</th></tr></thead>
                  <tbody>
                    {feeInvoices.map((f) => (
                      <tr key={f.id}>
                        <td>{f.invoice_number}</td>
                        <td>{f.client_name}</td>
                        <td>{f.description}</td>
                        <td>{fmtCurrency(f.total_amount)}</td>
                        <td>
                          <select className="ca-select" value={f.status} onChange={async (e) => { await api.put(`/ca-firm/fee-invoices/${f.id}`, { status: e.target.value }); await loadAll(); }}>
                            <option value="draft">Draft</option>
                            <option value="sent">Sent</option>
                            <option value="paid">Paid</option>
                            <option value="overdue">Overdue</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {section === 'documents' && (
            <div className="ca-card">
              <div className="ca-card__header">
                <h3 className="ca-card__title">Client Document Requests</h3>
                <span className="ca-kpi-hint">WhatsApp reminders use each business&apos;s own BYO Meta Cloud API credentials.</span>
              </div>
              <form className="ca-form-row" onSubmit={handleAddDoc}>
                <div className="ca-field"><label>Document Title</label><input className="ca-input" required value={docForm.title} onChange={(e) => setDocForm((p) => ({ ...p, title: e.target.value }))} /></div>
                <div className="ca-field">
                  <label>Client</label>
                  <select className="ca-select" value={docForm.company_id} onChange={(e) => setDocForm((p) => ({ ...p, company_id: e.target.value }))}>
                    <option value="">General</option>
                    {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div className="ca-field"><label>Period</label><input className="ca-input" type="month" value={docForm.period} onChange={(e) => setDocForm((p) => ({ ...p, period: e.target.value }))} /></div>
                <button type="submit" className="ca-btn ca-btn--primary">Request Document</button>
              </form>
              <div className="ca-table-wrap">
                <table className="ca-table">
                  <thead><tr><th>Title</th><th>Client</th><th>Period</th><th>Status</th></tr></thead>
                  <tbody>
                    {docRequests.map((d) => (
                      <tr key={d.id}>
                        <td>{d.title}</td>
                        <td>{d.company_name || '—'}</td>
                        <td>{d.period || '—'}</td>
                        <td>
                          <select className="ca-select" value={d.status} onChange={async (e) => { await api.put(`/ca-firm/document-requests/${d.id}`, { status: e.target.value }); await loadAll(); }}>
                            <option value="pending">Pending</option>
                            <option value="uploaded">Uploaded</option>
                            <option value="verified">Verified</option>
                            <option value="rejected">Rejected</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {section === 'settings' && (
            <div className="ca-grid-2">
              <div className="ca-card">
                <h3 className="ca-card__title">Firm Profile</h3>
                <form className="ca-card" style={{ padding: 0, border: 'none' }} onSubmit={handleSaveFirm}>
                  <div className="ca-field"><label>Firm Name</label><input className="ca-input" value={firmForm.name} onChange={(e) => setFirmForm((p) => ({ ...p, name: e.target.value }))} required /></div>
                  <div className="ca-form-row">
                    <div className="ca-field"><label>ICAI Reg. No.</label><input className="ca-input" value={firmForm.icai_reg_number} onChange={(e) => setFirmForm((p) => ({ ...p, icai_reg_number: e.target.value }))} /></div>
                    <div className="ca-field"><label>GSTIN</label><input className="ca-input" value={firmForm.gstin} onChange={(e) => setFirmForm((p) => ({ ...p, gstin: e.target.value }))} /></div>
                  </div>
                  <div className="ca-form-row">
                    <div className="ca-field"><label>Email</label><input className="ca-input" value={firmForm.email} onChange={(e) => setFirmForm((p) => ({ ...p, email: e.target.value }))} /></div>
                    <div className="ca-field"><label>Phone</label><input className="ca-input" value={firmForm.phone} onChange={(e) => setFirmForm((p) => ({ ...p, phone: e.target.value }))} /></div>
                  </div>
                  <div className="ca-field"><label>Address</label><textarea className="ca-textarea" rows={2} value={firmForm.address} onChange={(e) => setFirmForm((p) => ({ ...p, address: e.target.value }))} /></div>
                  {isPartner && <button type="submit" className="ca-btn ca-btn--primary">Save Firm Profile</button>}
                </form>
              </div>
              <div className="ca-card">
                <h3 className="ca-card__title">Activity Audit Log</h3>
                {activity.length === 0 ? (
                  <div className="ca-empty">No recent activity recorded.</div>
                ) : (
                  <div className="ca-table-wrap">
                    <table className="ca-table">
                      <thead><tr><th>Actor</th><th>Summary</th></tr></thead>
                      <tbody>
                        {activity.slice(0, 20).map((a) => (
                          <tr key={a.id}><td>{a.actor_name || 'System'}</td><td>{a.summary}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Invitations Modal (same flow as Books /businesses) */}
      {invitesModalOpen && (
        <div className="ca-modal-backdrop" role="dialog" aria-modal="true" aria-label="Client Invitations" onClick={() => setInvitesModalOpen(false)}>
          <div className="ca-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ca-card__header">
              <div>
                <h3 className="ca-card__title">Client Invitations</h3>
                <p className="ca-kpi-hint" style={{ margin: '2px 0 0' }}>Accept invitations from business owners to link their books to your firm.</p>
              </div>
              <button type="button" className="ca-btn ca-btn--sm" onClick={() => setInvitesModalOpen(false)} aria-label="Close invitations"><X size={14} /></button>
            </div>
            {pendingInvitations.length === 0 ? (
              <div className="ca-empty">No pending invitations right now.</div>
            ) : (
              pendingInvitations.map((inv) => (
                <div key={inv.id} className="ca-invite-card">
                  <div className="ca-card__header">
                    <div>
                      <strong>{inv.company_name}</strong>
                      <div className="ca-kpi-hint">Invited by {inv.invited_by_name || inv.invited_by_email || 'Business Owner'}</div>
                    </div>
                    <span className="ca-badge ca-badge--accent">{inv.role}</span>
                  </div>
                  {inv.note && <div className="ca-kpi-hint">&ldquo;{inv.note}&rdquo;</div>}
                  <div className="ca-invite-card__actions">
                    <button type="button" className="ca-btn ca-btn--sm ca-btn--danger" disabled={busyInviteId === inv.id} onClick={() => void handleRespondInvite(inv.id, 'decline')}>Decline</button>
                    <button type="button" className="ca-btn ca-btn--sm ca-btn--primary" disabled={busyInviteId === inv.id} onClick={() => void handleRespondInvite(inv.id, 'accept')}>
                      {busyInviteId === inv.id ? 'Processing…' : 'Accept & Link Client'}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Compliance Filing & Comments Modal */}
      {activeTask && (
        <div className="ca-modal-backdrop" role="dialog" aria-modal="true" aria-label="Filing details" onClick={() => setActiveTask(null)}>
          <div className="ca-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ca-card__header">
              <div>
                <h3 className="ca-card__title">{activeTask.title}</h3>
                <div className="ca-kpi-hint">{activeTask.company_name || 'Internal'} · {activeTask.period || ''}</div>
              </div>
              <button type="button" className="ca-btn ca-btn--sm" onClick={() => setActiveTask(null)} aria-label="Close filing modal"><X size={14} /></button>
            </div>

            <form className="ca-card" style={{ padding: 0, border: 'none' }} onSubmit={handleSaveTaskModal}>
              <div className="ca-form-row">
                <div className="ca-field">
                  <label>Status</label>
                  <select className="ca-select" value={taskEdit.status} onChange={(e) => setTaskEdit((p) => ({ ...p, status: e.target.value }))}>
                    <option value="todo">To do</option>
                    <option value="in_progress">In progress</option>
                    <option value="review">In review</option>
                    <option value="filed">Filed (Reviewer/Partner)</option>
                    <option value="blocked">Blocked</option>
                  </select>
                </div>
                <div className="ca-field">
                  <label>Filed Date</label>
                  <input className="ca-input" type="date" value={taskEdit.filed_date} onChange={(e) => setTaskEdit((p) => ({ ...p, filed_date: e.target.value }))} />
                </div>
              </div>
              <div className="ca-field">
                <label>ARN / Acknowledgement Number</label>
                <input className="ca-input" placeholder="e.g. AA2703261234567" value={taskEdit.arn_number} onChange={(e) => setTaskEdit((p) => ({ ...p, arn_number: e.target.value }))} />
              </div>
              <button type="submit" className="ca-btn ca-btn--primary">Save Filing Update</button>
            </form>

            <div className="ca-card" style={{ padding: '12px 0 0', border: 'none', borderTop: '1px solid var(--border)' }}>
              <div className="ca-card__header">
                <span className="ca-kpi-label"><MessageSquare size={12} style={{ verticalAlign: 'middle' }} /> Internal Review Comments</span>
              </div>
              <div className="ca-comments">
                {comments.length === 0 ? (
                  <div className="ca-kpi-hint">No comments yet.</div>
                ) : (
                  comments.map((cm) => (
                    <div key={cm.id} className="ca-comment">
                      <div className="ca-comment__head">
                        <strong>{cm.author_name}</strong>
                        <span>{cm.created_at ? cm.created_at.slice(0, 16).replace('T', ' ') : ''}</span>
                      </div>
                      <div>{cm.body}</div>
                    </div>
                  ))
                )}
              </div>
              <form className="ca-topbar__actions" onSubmit={handleAddComment}>
                <input className="ca-input" placeholder="Write a review note…" value={newComment} onChange={(e) => setNewComment(e.target.value)} />
                <button type="submit" className="ca-btn ca-btn--sm ca-btn--primary">Post</button>
              </form>
            </div>
          </div>
        </div>
      )}
      <CaHelpWidget />
    </div>
  );
}

function CaBroadcastBanner() {
  const [banner, setBanner] = useState<{ level: string; message: string } | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const configured = (import.meta.env.VITE_ADMIN_API_URL as string | undefined)?.replace(/\/+$/, '');
    const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    const base = configured || (isLocal ? 'http://localhost:3001' : 'https://admin.buriatma.dpdns.org');
    let cancelled = false;
    fetch(`${base}/public/broadcast?app=ca`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { active?: boolean; level?: string; message?: string } | null) => {
        if (!cancelled && data?.active && data.message) {
          setBanner({ level: data.level || 'info', message: data.message });
        }
      })
      .catch(() => {
        // Silent fail when offline
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!banner || dismissed) return null;
  const bg = banner.level === 'warning' ? '#451a03' : banner.level === 'success' ? '#052e16' : '#0c2340';
  const color = banner.level === 'warning' ? '#fde68a' : banner.level === 'success' ? '#86efac' : '#bae6fd';
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '8px 18px', background: bg, color, fontSize: 13 }}>
      <span>{banner.message}</span>
      <button type="button" onClick={() => setDismissed(true)} style={{ background: 'transparent', border: 0, color, cursor: 'pointer', fontSize: 16, lineHeight: 1 }} aria-label="Dismiss announcement">×</button>
    </div>
  );
}
