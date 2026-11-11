import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Copy, Check, Trash2, Ban, Mail, CircleCheck, CircleX, CircleSlash, CircleDashed } from 'lucide-react';
import type { OAuthClient } from '@/types';
import {
  Alert,
  Button,
  IconButton,
  Input,
  Textarea,
  Checkbox,
  Card,
  CardHeader,
  CardContent,
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  TableSkeleton,
  TableMessage,
  Pagination,
  Badge,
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
        toast.success('Invite created', { description: 'The invite link is on your clipboard.' });
      } else {
        toast.success('Invite created', { description: 'Copy its link from the list to share it.' });
      }
    },
  });

  const disableMutation = useMutation({
    mutationFn: (id: string) => api.admin.invites.disable(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['invites'] });
      setInviteToDisable(null);
      toast.success('Invite disabled');
    },
    onError: (err) => {
      setInviteToDisable(null);
      toast.error('Could not disable the invite', { description: getErrorMessage(err, 'Try again.') });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.admin.invites.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['invites'] });
      setShowDeleteModal(false);
      setSelectedInvite(null);
      toast.success('Invite deleted');
    },
    onError: (err) => {
      setShowDeleteModal(false);
      toast.error('Could not delete the invite', { description: getErrorMessage(err, 'Try again.') });
    },
  });

  const invites = data?.invites || [];
  const total = data?.total || 0;
  const totalPages = Math.ceil(total / 20);
  const roles = rolesData?.roles || [];
  const clients = (clientsData?.clients || []) as OAuthClient[];
  const restrictedClients = clients.filter((c) => !c.is_first_party);

  const getInviteStatus = (invite: Invite) => {
    if (invite.isDisabled) return { label: 'Disabled', variant: 'error' as const, icon: <CircleSlash /> };
    if (invite.expiresAt && invite.expiresAt * 1000 < Date.now()) {
      return { label: 'Expired', variant: 'error' as const, icon: <CircleX /> };
    }
    if (invite.maxUses > 0 && invite.uses >= invite.maxUses) {
      return { label: 'Used Up', variant: 'warning' as const, icon: <CircleDashed /> };
    }
    return { label: 'Active', variant: 'success' as const, icon: <CircleCheck /> };
  };

  const openCreate = () => {
    createMutation.reset();
    setShowCreateModal(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Invites"
        description={
          isLoading
            ? 'Links that let new people register.'
            : `${total} ${total === 1 ? 'invite link' : 'invite links'}. Registration is by invite only.`
        }
        actions={
          <Button icon={<Plus />} onClick={openCreate}>
            Create invite
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <p className="max-w-prose text-sm text-fg-muted">
            Create invite links to allow new users to register. You can optionally restrict invites to specific emails and auto-assign roles.
          </p>
        </CardHeader>
        <CardContent className="px-0 pb-0 sm:px-0 sm:pb-0">
          <Table className="min-w-[48rem]">
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Uses</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Expires</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="w-24">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableSkeleton columns={7} />
              ) : isError ? (
                <TableMessage columns={7}>
                  <ErrorState title="Invites did not load" onRetry={() => refetch()} isRetrying={isFetching} />
                </TableMessage>
              ) : invites.length === 0 ? (
                <TableMessage columns={7}>
                  <EmptyState
                    icon={<Mail />}
                    title="No invites yet"
                    description="People can only register with an invite link. Create one to bring someone in."
                    action={
                      <Button icon={<Plus />} onClick={openCreate}>
                        Create invite
                      </Button>
                    }
                  />
                </TableMessage>
              ) : (
                invites.map((invite) => {
                  const status = getInviteStatus(invite);
                  const copied = copiedCode === invite.code;
                  return (
                    <TableRow key={invite.id}>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          <code className="code-inline">{invite.code}</code>
                          <IconButton
                            size="sm"
                            label={copied ? 'Invite link copied' : `Copy invite link for ${invite.code}`}
                            icon={copied ? <Check className="text-success" /> : <Copy />}
                            onClick={async () => {
                              const ok = await copyToClipboard(invite.code);
                              if (!ok) {
                                toast.error('Could not copy the invite link', {
                                  description: `${window.location.origin}/register?invite=${invite.code}`,
                                });
                              }
                            }}
                          />
                        </div>
                        {invite.title && <p className="mt-1 max-w-[16rem] truncate text-xs text-fg-subtle">{invite.title}</p>}
                      </TableCell>
                      <TableCell className="text-fg-muted">
                        {invite.email || <span className="text-fg-subtle">Any</span>}
                      </TableCell>
                      <TableCell>
                        <span className="tabular font-mono text-xs">
                          {invite.uses}/{invite.maxUses || '∞'}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge variant={status.variant} icon={status.icon}>
                          {status.label}
                        </Badge>
                      </TableCell>
                      <TableCell
                        className="whitespace-nowrap text-fg-muted"
                        title={invite.expiresAt ? formatDate(invite.expiresAt) : undefined}
                      >
                        {invite.expiresAt ? formatExpiry(invite.expiresAt) : 'Never'}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-fg-muted">
                        {formatDate(invite.createdAt)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-0.5">
                          {!invite.isDisabled && status.label === 'Active' && (
                            <IconButton
                              size="sm"
                              label={`Disable invite ${invite.code}`}
                              icon={<Ban />}
                              onClick={() => setInviteToDisable(invite)}
                            />
                          )}
                          <IconButton
                            size="sm"
                            tone="danger"
                            label={`Delete invite ${invite.code}`}
                            icon={<Trash2 />}
                            onClick={() => {
                              setSelectedInvite(invite);
                              setShowDeleteModal(true);
                            }}
                          />
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>

          <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
        </CardContent>
      </Card>

      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Create invite"
        description="Generate a new invite link for user registration"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowCreateModal(false)}>
              Cancel
            </Button>
            <Button type="submit" form="create-invite-form" isLoading={createMutation.isPending}>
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
          className="space-y-5"
        >
          {createMutation.isError && (
            <Alert variant="error" title="The invite was not created">
              {getErrorMessage(createMutation.error, 'Check the fields and try again.')}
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
            <fieldset>
              <legend className="text-sm font-medium text-fg">Auto-assign roles</legend>
              <div className="mt-2 space-y-2">
                {roles.map((role) => (
                  <Checkbox
                    key={role.id}
                    boxed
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
              </div>
            </fieldset>
          )}
          {restrictedClients.length > 0 && (
            <fieldset>
              <legend className="text-sm font-medium text-fg">Auto-authorize for apps</legend>
              <div className="mt-2 space-y-2">
                {restrictedClients.map((client) => (
                  <Checkbox
                    key={client.id}
                    boxed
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
              </div>
            </fieldset>
          )}
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(inviteToDisable)}
        onClose={() => setInviteToDisable(null)}
        onConfirm={() => inviteToDisable && disableMutation.mutate(inviteToDisable.id)}
        title="Disable this invite?"
        description={`The link for ${inviteToDisable?.code} stops working immediately. Disabling cannot be undone from this dashboard.`}
        confirmLabel="Disable invite"
        destructive
        isLoading={disableMutation.isPending}
      />

      <ConfirmDialog
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={() => selectedInvite && deleteMutation.mutate(selectedInvite.id)}
        title="Delete invite?"
        description={`Are you sure you want to delete invite ${selectedInvite?.code}? This action cannot be undone.`}
        confirmLabel="Delete invite"
        destructive
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
