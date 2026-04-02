import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Copy, Trash2, Ban, Check } from 'lucide-react';
import type { OAuthClient } from '@/types';
import {
  Button,
  Input,
  Card,
  CardHeader,
  CardContent,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  Badge,
  Modal,
} from '@/components/ui';
import { api } from '@/lib/api';
import { formatDate, formatRelativeTime } from '@/lib/utils';
import type { Invite, Role } from '@/types';

export function InvitesPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(0);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [selectedInvite, setSelectedInvite] = useState<Invite | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [newInvite, setNewInvite] = useState({
    email: '',
    maxUses: 1,
    expiresInDays: 7,
    roleIds: [] as string[],
    title: '',
    description: '',
    clientIds: [] as string[],
  });

  const { data, isLoading } = useQuery({
    queryKey: ['invites', page],
    queryFn: () => api.admin.invites.list({ limit: 20, offset: page * 20 }),
  });

  const { data: rolesData } = useQuery({
    queryKey: ['roles'],
    queryFn: () => api.admin.roles.list(),
  });

  const { data: clientsData } = useQuery({
    queryKey: ['clients'],
    queryFn: () => api.admin.clients.list({ limit: 100 }),
  });

  const createMutation = useMutation({
    mutationFn: (data: typeof newInvite) =>
      api.admin.invites.create({
        email: data.email || undefined,
        maxUses: data.maxUses,
        expiresInDays: data.expiresInDays,
        roleIds: data.roleIds.length > 0 ? data.roleIds : undefined,
        title: data.title || undefined,
        description: data.description || undefined,
        clientIds: data.clientIds.length > 0 ? data.clientIds : undefined,
      }),
    onSuccess: (invite) => {
      queryClient.invalidateQueries({ queryKey: ['invites'] });
      setShowCreateModal(false);
      setNewInvite({ email: '', maxUses: 1, expiresInDays: 7, roleIds: [], title: '', description: '', clientIds: [] });
      copyToClipboard(invite.code);
    },
  });

  const disableMutation = useMutation({
    mutationFn: (id: string) => api.admin.invites.disable(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['invites'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.admin.invites.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['invites'] });
      setShowDeleteModal(false);
      setSelectedInvite(null);
    },
  });

  const invites = data?.invites || [];
  const total = data?.total || 0;
  const totalPages = Math.ceil(total / 20);
  const roles = rolesData?.roles || [];
  const clients = (clientsData?.clients || []) as OAuthClient[];

  const copyToClipboard = (code: string) => {
    const inviteUrl = `${window.location.origin}/register?invite=${code}`;
    navigator.clipboard.writeText(inviteUrl);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const getInviteStatus = (invite: Invite) => {
    if (invite.isDisabled) return { label: 'Disabled', variant: 'error' as const };
    if (invite.expiresAt && invite.expiresAt * 1000 < Date.now()) {
      return { label: 'Expired', variant: 'error' as const };
    }
    if (invite.maxUses > 0 && invite.uses >= invite.maxUses) {
      return { label: 'Used Up', variant: 'warning' as const };
    }
    return { label: 'Active', variant: 'success' as const };
  };

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-serif">Invites</h1>
          <p className="text-fg-muted mt-1">{total} invite links</p>
        </div>
        <Button onClick={() => setShowCreateModal(true)}>
          <Plus className="h-4 w-4 mr-2" />
          Create Invite
        </Button>
      </div>

      <Card>
        <CardHeader>
          <p className="text-sm text-fg-muted">
            Create invite links to allow new users to register. You can optionally restrict invites to specific emails and auto-assign roles.
          </p>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Uses</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Expires</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="w-24"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-fg-muted">
                    Loading...
                  </TableCell>
                </TableRow>
              ) : invites.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-fg-muted">
                    No invites found
                  </TableCell>
                </TableRow>
              ) : (
                invites.map((invite) => {
                  const status = getInviteStatus(invite);
                  return (
                    <TableRow key={invite.id}>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <code className="text-sm bg-bg-subtle px-2 py-1 rounded">
                            {invite.code}
                          </code>
                          <button
                            onClick={() => copyToClipboard(invite.code)}
                            className="p-1 hover:bg-bg-subtle rounded"
                            title="Copy invite link"
                          >
                            {copiedCode === invite.code ? (
                              <Check className="h-4 w-4 text-success" />
                            ) : (
                              <Copy className="h-4 w-4 text-fg-muted" />
                            )}
                          </button>
                        </div>
                      </TableCell>
                      <TableCell className="text-fg-muted">
                        {invite.email || 'Any'}
                      </TableCell>
                      <TableCell>
                        <span className="font-mono">
                          {invite.uses}/{invite.maxUses || '∞'}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge variant={status.variant}>{status.label}</Badge>
                      </TableCell>
                      <TableCell className="text-fg-muted">
                        {invite.expiresAt
                          ? formatRelativeTime(invite.expiresAt)
                          : 'Never'}
                      </TableCell>
                      <TableCell className="text-fg-muted">
                        {formatDate(invite.createdAt)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          {!invite.isDisabled && status.label === 'Active' && (
                            <button
                              onClick={() => disableMutation.mutate(invite.id)}
                              className="p-1 hover:bg-bg-subtle rounded text-fg-muted hover:text-fg"
                              title="Disable"
                            >
                              <Ban className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            onClick={() => {
                              setSelectedInvite(invite);
                              setShowDeleteModal(true);
                            }}
                            className="p-1 hover:bg-bg-subtle rounded text-fg-muted hover:text-error"
                            title="Delete"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>

          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-border">
              <p className="text-sm text-fg-muted">
                Page {page + 1} of {totalPages}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  disabled={page === 0}
                >
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  disabled={page >= totalPages - 1}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Create Invite"
        description="Generate a new invite link for user registration"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate(newInvite);
          }}
          className="space-y-4"
        >
          <Input
            label="Title (optional)"
            type="text"
            placeholder="Landing page title"
            value={newInvite.title}
            onChange={(e) => setNewInvite((i) => ({ ...i, title: e.target.value }))}
          />
          <div>
            <label className="block text-sm font-medium mb-1">Description (optional)</label>
            <textarea
              className="w-full px-3 py-2 bg-bg-base border border-border rounded text-sm text-fg focus:outline-none focus:border-accent focus:ring-1 focus:ring-accent resize-none"
              rows={2}
              placeholder="Shown on the invite landing page"
              value={newInvite.description}
              onChange={(e) => setNewInvite((i) => ({ ...i, description: e.target.value }))}
            />
          </div>
          <Input
            label="Email (optional)"
            type="email"
            placeholder="Restrict to specific email"
            value={newInvite.email}
            onChange={(e) => setNewInvite((i) => ({ ...i, email: e.target.value }))}
          />
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Max Uses"
              type="number"
              min={1}
              max={1000}
              value={newInvite.maxUses}
              onChange={(e) => setNewInvite((i) => ({ ...i, maxUses: parseInt(e.target.value) || 1 }))}
            />
            <Input
              label="Expires In (days)"
              type="number"
              min={1}
              max={365}
              value={newInvite.expiresInDays}
              onChange={(e) => setNewInvite((i) => ({ ...i, expiresInDays: parseInt(e.target.value) || 7 }))}
            />
          </div>
          {roles.length > 0 && (
            <div>
              <label className="block text-sm font-medium mb-2">Auto-assign Roles</label>
              <div className="space-y-2">
                {roles.map((role) => (
                  <label key={role.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={newInvite.roleIds.includes(role.id)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setNewInvite((i) => ({ ...i, roleIds: [...i.roleIds, role.id] }));
                        } else {
                          setNewInvite((i) => ({ ...i, roleIds: i.roleIds.filter((r) => r !== role.id) }));
                        }
                      }}
                      className="rounded border-border"
                    />
                    <span className="text-sm">{role.name}</span>
                    {role.description && (
                      <span className="text-xs text-fg-muted">- {role.description}</span>
                    )}
                  </label>
                ))}
              </div>
            </div>
          )}
          {clients.length > 0 && (
            <div>
              <label className="block text-sm font-medium mb-2">Auto-authorize for Apps</label>
              <div className="space-y-2">
                {clients.filter((c) => !c.is_first_party).map((client) => (
                  <label key={client.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={newInvite.clientIds.includes(client.id)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setNewInvite((i) => ({ ...i, clientIds: [...i.clientIds, client.id] }));
                        } else {
                          setNewInvite((i) => ({ ...i, clientIds: i.clientIds.filter((c) => c !== client.id) }));
                        }
                      }}
                      className="rounded border-border"
                    />
                    <span className="text-sm">{client.name}</span>
                    {client.description && (
                      <span className="text-xs text-fg-muted">- {client.description}</span>
                    )}
                  </label>
                ))}
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-4">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setShowCreateModal(false)}
            >
              Cancel
            </Button>
            <Button type="submit" isLoading={createMutation.isPending}>
              Create Invite
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        title="Delete Invite"
        description={`Are you sure you want to delete invite ${selectedInvite?.code}? This action cannot be undone.`}
      >
        <div className="flex justify-end gap-2 pt-4">
          <Button variant="secondary" onClick={() => setShowDeleteModal(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => selectedInvite && deleteMutation.mutate(selectedInvite.id)}
            isLoading={deleteMutation.isPending}
          >
            Delete
          </Button>
        </div>
      </Modal>
    </div>
  );
}
