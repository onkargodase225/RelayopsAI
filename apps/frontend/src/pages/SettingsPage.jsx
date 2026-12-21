import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus, Trash2 } from 'lucide-react';
import { orgService } from '../services/index.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../components/common/ToastProvider.jsx';
import { Card, CardHeader, Skeleton } from '../components/common/Card.jsx';
import { Input, Select } from '../components/common/Input.jsx';
import { Button } from '../components/common/Button.jsx';
import { Badge } from '../components/common/Badge.jsx';
import { extractErrorMessage } from '../utils/format.js';

export function SettingsPage() {
  const { organization, setOrganization, hasRole, user } = useAuth();
  const canAdmin = hasRole('ADMIN');
  const toast = useToast();
  const queryClient = useQueryClient();

  const [orgName, setOrgName] = useState(organization?.name || '');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState('DEVELOPER');
  const [tempPasswordInfo, setTempPasswordInfo] = useState(null);

  useEffect(() => {
    setOrgName(organization?.name || '');
  }, [organization]);

  const membersQuery = useQuery({
    queryKey: ['members'],
    queryFn: orgService.listMembers,
  });

  const updateOrgMutation = useMutation({
    mutationFn: orgService.updateCurrent,
    onSuccess: (updated) => {
      setOrganization(updated);
      toast.success('Settings saved');
    },
    onError: (err) => toast.error('Update failed', extractErrorMessage(err)),
  });

  const inviteMutation = useMutation({
    mutationFn: orgService.inviteMember,
    onSuccess: (member) => {
      queryClient.invalidateQueries({ queryKey: ['members'] });
      setInviteEmail('');
      setInviteName('');
      if (member.temporaryPassword) {
        setTempPasswordInfo({ email: member.email, password: member.temporaryPassword });
      }
      toast.success('Member added', `${member.email} joined as ${member.role}.`);
    },
    onError: (err) => toast.error('Invite failed', extractErrorMessage(err)),
  });

  const roleMutation = useMutation({
    mutationFn: ({ memberId, role }) => orgService.changeRole(memberId, role),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['members'] });
      toast.success('Role updated');
    },
    onError: (err) => toast.error('Role update failed', extractErrorMessage(err)),
  });

  const removeMutation = useMutation({
    mutationFn: orgService.removeMember,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['members'] });
      toast.success('Member removed');
    },
    onError: (err) => toast.error('Remove failed', extractErrorMessage(err)),
  });

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-widest text-brand-400">
          Workspace Administration
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">Settings</h1>
        <p className="mt-1 text-sm text-slate-400">
          Manage your organization profile, team members, and role-based access control.
        </p>
      </div>

      {/* Organization settings */}
      <Card>
        <CardHeader title="Organization Profile" description={`Slug: ${organization?.slug || '—'} · Plan: ${organization?.plan || 'STARTER'}`} />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateOrgMutation.mutate({ name: orgName.trim() });
          }}
          className="flex flex-col gap-3 p-5 sm:flex-row sm:items-end"
        >
          <div className="flex-1">
            <Input
              id="org-name"
              label="Organization Name"
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
              disabled={!canAdmin}
              required
            />
          </div>
          {canAdmin && (
            <Button type="submit" loading={updateOrgMutation.isPending}>
              Save Changes
            </Button>
          )}
        </form>
      </Card>

      {/* Invite member */}
      {canAdmin && (
        <Card>
          <CardHeader title="Add Team Member" description="Assign Owner, Admin, Developer, or Viewer permissions." />
          <div className="space-y-4 p-5">
            {tempPasswordInfo && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                New user <strong>{tempPasswordInfo.email}</strong> created with temporary password:{' '}
                <code className="font-mono font-semibold text-white">{tempPasswordInfo.password}</code>
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                inviteMutation.mutate({
                  email: inviteEmail.trim(),
                  name: inviteName.trim() || undefined,
                  role: inviteRole,
                });
              }}
              className="grid gap-3 md:grid-cols-4 md:items-end"
            >
              <Input
                id="invite-name"
                label="Name"
                placeholder="Sam Rivera"
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
              />
              <Input
                id="invite-email"
                label="Email"
                type="email"
                placeholder="sam@company.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                required
              />
              <Select
                id="invite-role"
                label="Role"
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value)}
              >
                <option value="ADMIN">Admin</option>
                <option value="DEVELOPER">Developer</option>
                <option value="VIEWER">Viewer</option>
              </Select>
              <Button type="submit" loading={inviteMutation.isPending}>
                <UserPlus className="h-4 w-4" /> Add Member
              </Button>
            </form>
          </div>
        </Card>
      )}

      {/* Members table */}
      <Card className="overflow-hidden">
        <CardHeader title="Organization Members" />
        {membersQuery.isLoading ? (
          <div className="space-y-2 p-5">
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-surface-700 bg-surface-950/60 text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-5 py-3 font-medium">Member</th>
                  <th className="px-4 py-3 font-medium">Email</th>
                  <th className="px-4 py-3 font-medium">Role</th>
                  {canAdmin && <th className="px-4 py-3 text-right font-medium">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-800">
                {(membersQuery.data || []).map((m) => (
                  <tr key={m.id}>
                    <td className="px-5 py-3.5 text-xs font-medium text-slate-100">
                      {m.name} {m.userId === user?.id && <span className="text-slate-500">(you)</span>}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-400">{m.email}</td>
                    <td className="px-4 py-3.5">
                      {canAdmin && m.role !== 'OWNER' ? (
                        <select
                          value={m.role}
                          onChange={(e) => roleMutation.mutate({ memberId: m.id, role: e.target.value })}
                          className="rounded-md border border-surface-700 bg-surface-950 px-2 py-1 text-xs text-slate-200"
                        >
                          <option value="ADMIN">ADMIN</option>
                          <option value="DEVELOPER">DEVELOPER</option>
                          <option value="VIEWER">VIEWER</option>
                        </select>
                      ) : (
                        <Badge variant={m.role === 'OWNER' ? 'violet' : 'slate'}>{m.role}</Badge>
                      )}
                    </td>
                    {canAdmin && (
                      <td className="px-4 py-3.5 text-right">
                        {m.role !== 'OWNER' && m.userId !== user?.id && (
                          <button
                            onClick={() => removeMutation.mutate(m.id)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-surface-800 hover:text-rose-400"
                            aria-label={`Remove ${m.email}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

