import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Copy, Check, Trash2, Ban, CircleCheck, CircleX, CircleSlash, CircleDashed } from 'lucide-react';
import type { OAuthClient } from '@/types';
import {
  Alert,
  Button,
  IconButton,
  Input,
  Textarea,
  Checkbox,
  Panel,
  PanelHead,
  PanelTitle,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  TableSkeleton,
  TableMessage,
  Pagination,
  Status,
  Modal,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  PageHeader,
  toast,
} from '@/components/ui';
import { api } from '@/lib/api';
import { copyText, formatDate, formatExpiry, getErrorMessage } from '@/lib/utils';
import type { Invite } from '@/types';

const EMPTY_INVITE = {
  email: '',
  maxUses: 1,
  expiresInDays: 7,
  roleIds: [] as string[],
  title: '',
  description: '',
  clientIds: [] as string[],
};

export function InvitesPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(0);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [selectedInvite, setSelectedInvite] = useState<Invite | null>(null);
  const [inviteToDisable, setInviteToDisable] = useState<Invite | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [newInvite, setNewInvite] = useState({ ...EMPTY_INVITE });

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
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

  const copyToClipboard = async (code: string) => {
    const inviteUrl = `${window.location.origin}/register?invite=${code}`;
    const ok = await copyText(inviteUrl);
    if (ok) {
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    }
    return ok;
  };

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
    onSuccess: async (invite) => {
      queryClient.invalidateQueries({ queryKey: ['invites'] });
      setShowCreateModal(false);
      setNewInvite({ ...EMPTY_INVITE });
      const copied = await copyToClipboard(invite.code);
      if (copied) {
        toast.success('Invite created.', { description: 'The invite link is on your clipboard.' });
      } else {
        toast.success('Invite created.', { description: 'Copy its link from the list to share it.' });
      }
    },
  });

  const disableMutation = useMutation({
    mutationFn: (id: string) => api.admin.invites.disable(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['invites'] });
      setInviteToDisable(null);
      toast.success('Invite disabled.');
    },
    onError: (err) => {
      setInviteToDisable(null);
      toast.error('The invite was not disabled.', { description: getErrorMessage(err, 'Try again.') });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.admin.invites.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['invites'] });
      setShowDeleteModal(false);
      setSelectedInvite(null);
      toast.success('Invite deleted.');
    },
    onError: (err) => {
      setShowDeleteModal(false);
      toast.error('The invite was not deleted.', { description: getErrorMessage(err, 'Try again.') });
    },
  });

  const invites = data?.invites || [];
  const total = data?.total || 0;
  const roles = rolesData?.roles || [];
  const clients = (clientsData?.clients || []) as OAuthClient[];
  const restrictedClients = clients.filter((c) => !c.is_first_party);

  const getInviteStatus = (invite: Invite) => {
    if (invite.isDisabled) return { label: 'Disabled', tone: 'danger' as const, icon: <CircleSlash /> };
    if (invite.expiresAt && invite.expiresAt * 1000 < Date.now()) {
      return { label: 'Expired', tone: 'danger' as const, icon: <CircleX /> };
    }
    if (invite.maxUses > 0 && invite.uses >= invite.maxUses) {
      return { label: 'Used up', tone: 'warning' as const, icon: <CircleDashed /> };
    }
    return { label: 'Active', tone: 'success' as const, icon: <CircleCheck /> };
  };

  const openCreate = () => {
    createMutation.reset();
    setShowCreateModal(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invites"
        actions={
          <Button variant="primary" onClick={openCreate}>
            Create invite
          </Button>
        }
      />

      <p className="max-w-measure text-text-muted">
        Create invite links to allow new users to register. You can optionally restrict invites to specific emails and auto-assign roles.
      </p>

      <Panel aria-busy={isLoading || undefined}>
        <PanelHead>
          <PanelTitle>Invite links</PanelTitle>
          <span className="type-data text-text-muted" aria-live="polite">
            {isLoading ? 'Loading' : total.toLocaleString('en-US')}
          </span>
        </PanelHead>
        <Table className="min-w-[800px]">
          <TableHeader>
            <TableRow>
              <TableHead>Code</TableHead>
              <TableHead>Email</TableHead>
              <TableHead numeric>Uses</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Expires</TableHead>
              <TableHead>Created</TableHead>
              <TableHead actions>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableSkeleton columns={7} />
            ) : isError ? (
              <TableMessage columns={7}>
                <ErrorState
                  message="Invites could not be loaded. The server did not respond."
                  onRetry={() => refetch()}
                  isRetrying={isFetching}
                />
              </TableMessage>
            ) : invites.length === 0 ? (
              <TableMessage columns={7}>
                <EmptyState message="No invites." action={<Button onClick={openCreate}>Create invite</Button>} />
              </TableMessage>
            ) : (
              invites.map((invite) => {
                const status = getInviteStatus(invite);
                const copied = copiedCode === invite.code;
                return (
                  <TableRow key={invite.id}>
                    <TableCell>
                      <span className="flex items-center gap-1" title={invite.title || undefined}>
                        <span className="type-data">{invite.code}</span>
                        <IconButton
                          size="sm"
                          label={copied ? 'Invite link copied' : `Copy invite link for ${invite.code}`}
                          icon={copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                          onClick={async () => {
                            const ok = await copyToClipboard(invite.code);
                            if (!ok) {
                              toast.error('The invite link was not copied.', {
                                description: `Copy it manually: ${window.location.origin}/register?invite=${invite.code}`,
                              });
                            }
                          }}
                        />
                      </span>
                    </TableCell>
                    <TableCell className="text-text-muted">{invite.email || 'Any'}</TableCell>
                    <TableCell numeric>
                      {invite.uses}/{invite.maxUses || '∞'}
                    </TableCell>
                    <TableCell>
                      <Status tone={status.tone} icon={status.icon}>{status.label}</Status>
                    </TableCell>
                    <TableCell
                      className="type-data text-text-muted"
                      title={invite.expiresAt ? formatDate(invite.expiresAt) : undefined}
                    >
                      {invite.expiresAt ? formatExpiry(invite.expiresAt) : 'Never'}
                    </TableCell>
                    <TableCell className="type-data text-text-muted">{formatDate(invite.createdAt)}</TableCell>
                    <TableCell actions>
                      <span className="flex items-center justify-end gap-1">
                        {!invite.isDisabled && status.label === 'Active' && (
                          <IconButton
                            size="sm"
                            label={`Disable invite ${invite.code}`}
                            icon={<Ban aria-hidden="true" />}
                            onClick={() => setInviteToDisable(invite)}
                          />
                        )}
                        <IconButton
                          size="sm"
                          label={`Delete invite ${invite.code}`}
                          icon={<Trash2 aria-hidden="true" />}
                          onClick={() => {
                            setSelectedInvite(invite);
                            setShowDeleteModal(true);
                          }}
                        />
                      </span>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>

        <Pagination page={page} pageSize={20} total={total} onPageChange={setPage} />
      </Panel>

      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Create invite"
        description="Generate a new invite link for user registration"
        footer={
          <>
            <Button onClick={() => setShowCreateModal(false)}>Cancel</Button>
            <Button
              type="submit"
              form="create-invite-form"
              variant="solid"
              isLoading={createMutation.isPending}
              loadingLabel="Creating invite"
            >
              Create invite
            </Button>
          </>
        }
      >
        <form
          id="create-invite-form"
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate(newInvite);
          }}
          className="grid gap-4"
        >
          {createMutation.isError && (
            <Alert variant="danger">
              The invite was not created. {getErrorMessage(createMutation.error, 'Check the fields and try again.')}
            </Alert>
          )}
          <Input
            label="Title"
            optional
            type="text"
            placeholder="Landing page title"
            hint="Heading on the page the invited person sees."
            value={newInvite.title}
            onChange={(e) => setNewInvite((i) => ({ ...i, title: e.target.value }))}
          />
          <Textarea
            label="Description"
            optional
            rows={2}
            placeholder="Shown on the invite landing page"
            value={newInvite.description}
            onChange={(e) => setNewInvite((i) => ({ ...i, description: e.target.value }))}
          />
          <Input
            label="Email"
            optional
            type="email"
            autoComplete="off"
            placeholder="Restrict to specific email"
            hint="Leave empty to let anyone with the link register."
            value={newInvite.email}
            onChange={(e) => setNewInvite((i) => ({ ...i, email: e.target.value }))}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Max uses"
              type="number"
              min={1}
              max={1000}
              value={newInvite.maxUses}
              onChange={(e) => setNewInvite((i) => ({ ...i, maxUses: parseInt(e.target.value) || 1 }))}
            />
            <Input
              label="Expires in (days)"
              type="number"
              min={1}
              max={365}
              value={newInvite.expiresInDays}
              onChange={(e) => setNewInvite((i) => ({ ...i, expiresInDays: parseInt(e.target.value) || 7 }))}
            />
          </div>
          {roles.length > 0 && (
            <fieldset className="grid gap-2">
              <legend className="type-field-label mb-2">Auto-assign roles</legend>
              {roles.map((role) => (
                <Checkbox
                  key={role.id}
                  checked={newInvite.roleIds.includes(role.id)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setNewInvite((i) => ({ ...i, roleIds: [...i.roleIds, role.id] }));
                    } else {
                      setNewInvite((i) => ({ ...i, roleIds: i.roleIds.filter((r) => r !== role.id) }));
                    }
                  }}
                  label={role.name}
                  description={role.description || undefined}
                />
              ))}
            </fieldset>
          )}
          {restrictedClients.length > 0 && (
            <fieldset className="grid gap-2">
              <legend className="type-field-label mb-2">Auto-authorize for apps</legend>
              {restrictedClients.map((client) => (
                <Checkbox
                  key={client.id}
                  checked={newInvite.clientIds.includes(client.id)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setNewInvite((i) => ({ ...i, clientIds: [...i.clientIds, client.id] }));
                    } else {
                      setNewInvite((i) => ({ ...i, clientIds: i.clientIds.filter((c) => c !== client.id) }));
                    }
                  }}
                  label={client.name}
                  description={client.description || undefined}
                />
              ))}
            </fieldset>
          )}
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(inviteToDisable)}
        onClose={() => setInviteToDisable(null)}
        onConfirm={() => inviteToDisable && disableMutation.mutate(inviteToDisable.id)}
        title={`Disable invite ${inviteToDisable?.code}`}
        description="The link stops working immediately. A disabled invite cannot be enabled again from this dashboard. This cannot be undone."
        confirmLabel="Disable invite"
        confirmingLabel="Disabling invite"
        tone="irreversible"
        isLoading={disableMutation.isPending}
      />

      <ConfirmDialog
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={() => selectedInvite && deleteMutation.mutate(selectedInvite.id)}
        title={`Delete invite ${selectedInvite?.code}`}
        description="The link stops working immediately. This cannot be undone."
        confirmLabel="Delete invite"
        confirmingLabel="Deleting invite"
        tone="irreversible"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
