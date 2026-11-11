import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Search, Ellipsis, CircleCheck, CircleSlash, Clock } from 'lucide-react';
import {
  Alert,
  Avatar,
  Button,
  IconButton,
  Input,
  PasswordInput,
  Textarea,
  Checkbox,
  Panel,
  PanelHead,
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
  Status,
  Modal,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Menu,
  PageHeader,
  Skeleton,
  toast,
} from '@/components/ui';
import { api } from '@/lib/api';
import { formatDate, formatRelativeTime, getErrorMessage } from '@/lib/utils';
import type { User } from '@/types';

const EMPTY_NEW_USER = {
  email: '',
  password: '',
  isAdmin: false,
  username: '',
  displayName: '',
  firstName: '',
  lastName: '',
};

type PendingChange =
  | { kind: 'make-admin'; user: User }
  | { kind: 'remove-admin'; user: User }
  | { kind: 'disable'; user: User };

export function UsersPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showRolesModal, setShowRolesModal] = useState(false);
  const [pendingChange, setPendingChange] = useState<PendingChange | null>(null);
  const [newUser, setNewUser] = useState({ ...EMPTY_NEW_USER });
  const [editProfile, setEditProfile] = useState({
    username: '',
    display_name: '',
    first_name: '',
    last_name: '',
    bio: '',
    phone: '',
    locale: 'en',
    timezone: 'UTC',
  });

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ['users', search, page],
    queryFn: () => api.admin.users.list({ search, limit: 20, offset: page * 20 }),
  });

  const { data: rolesData, isLoading: rolesLoading } = useQuery({
    queryKey: ['roles'],
    queryFn: () => api.admin.roles.list(),
  });

  const createMutation = useMutation({
    mutationFn: (data: { email: string; password: string; isAdmin: boolean }) =>
      api.admin.users.create(data),
    onSuccess: async (user) => {
      // Update profile fields if any were provided
      const hasProfile = newUser.username || newUser.displayName || newUser.firstName || newUser.lastName;
      let profileSaved = true;
      if (hasProfile) {
        try {
          await api.admin.users.updateProfile(user.id, {
            username: newUser.username || undefined,
            display_name: newUser.displayName || undefined,
            first_name: newUser.firstName || undefined,
            last_name: newUser.lastName || undefined,
          });
        } catch (err) {
          profileSaved = false;
          toast.error('User created, but the profile was not saved.', {
            description: getErrorMessage(err, 'Open the user and edit the profile to try again.'),
          });
        }
      }
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setShowCreateModal(false);
      setNewUser({ ...EMPTY_NEW_USER });
      if (profileSaved) toast.success(`User ${user.email} created.`);
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: { isAdmin?: boolean; isDisabled?: boolean } }) =>
      api.admin.users.update(id, data),
    onSuccess: (_result, variables) => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setPendingChange(null);
      if (variables.data.isAdmin === true) toast.success('Admin access granted.');
      else if (variables.data.isAdmin === false) toast.success('Admin access removed.');
      else if (variables.data.isDisabled === true) toast.success('Account disabled.');
      else toast.success('Account enabled.');
    },
    onError: (err) => {
      setPendingChange(null);
      toast.error('The user was not updated.', { description: getErrorMessage(err, 'Try again.') });
    },
  });

  const updateProfileMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: typeof editProfile }) =>
      api.admin.users.updateProfile(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setShowEditModal(false);
      setSelectedUser(null);
      toast.success('Profile saved.');
    },
  });

  const assignRoleMutation = useMutation({
    mutationFn: ({ userId, roleId }: { userId: string; roleId: string }) =>
      api.admin.users.assignRole(userId, roleId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success('Role assigned.');
    },
    onError: (err) => toast.error('The role was not assigned.', { description: getErrorMessage(err, 'Try again.') }),
  });

  const removeRoleMutation = useMutation({
    mutationFn: ({ userId, roleId }: { userId: string; roleId: string }) =>
      api.admin.users.removeRole(userId, roleId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success('Role removed.');
    },
    onError: (err) => toast.error('The role was not removed.', { description: getErrorMessage(err, 'Try again.') }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.admin.users.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setShowDeleteModal(false);
      setSelectedUser(null);
      toast.success('User deleted.');
    },
    onError: (err) => {
      setShowDeleteModal(false);
      toast.error('The user was not deleted.', { description: getErrorMessage(err, 'Try again.') });
    },
  });

  const users = data?.users || [];
  const total = data?.total || 0;
  const roles = rolesData?.roles || [];

  // Dialogs hold a snapshot of the user; prefer the fresh row so role and
  // status changes show up without reopening.
  const liveSelectedUser = selectedUser ? users.find((u) => u.id === selectedUser.id) || selectedUser : null;

  const openCreateModal = () => {
    createMutation.reset();
    setNewUser({ ...EMPTY_NEW_USER });
    setShowCreateModal(true);
  };

  const openEditModal = (user: User) => {
    updateProfileMutation.reset();
    setSelectedUser(user);
    setEditProfile({
      username: user.username || '',
      display_name: user.display_name || '',
      first_name: user.first_name || '',
      last_name: user.last_name || '',
      bio: user.bio || '',
      phone: user.phone || '',
      locale: user.locale || 'en',
      timezone: user.timezone || 'UTC',
    });
    setShowEditModal(true);
  };

  const openRolesModal = (user: User) => {
    setSelectedUser(user);
    setShowRolesModal(true);
  };

  const getUserDisplayName = (user: User) => {
    if (user.display_name) return user.display_name;
    if (user.first_name || user.last_name) {
      return [user.first_name, user.last_name].filter(Boolean).join(' ');
    }
    return null;
  };

  const confirmCopy: Record<
    PendingChange['kind'],
    { title: (email: string) => string; body: string; action: string; working: string; tone: 'neutral' | 'danger' }
  > = {
    'make-admin': {
      title: (email) => `Make ${email} an administrator`,
      body: 'This account gets full access to this dashboard, including users, clients, API keys and settings.',
      action: 'Make admin',
      working: 'Making admin',
      tone: 'neutral',
    },
    'remove-admin': {
      title: (email) => `Remove admin access from ${email}`,
      body: 'This account loses access to this dashboard and keeps its regular account.',
      action: 'Remove admin',
      working: 'Removing admin',
      tone: 'danger',
    },
    disable: {
      title: (email) => `Disable ${email}`,
      body: 'This account cannot sign in until you enable it again.',
      action: 'Disable account',
      working: 'Disabling account',
      tone: 'danger',
    },
  };

  const applyPendingChange = () => {
    if (!pendingChange) return;
    const { kind, user } = pendingChange;
    if (kind === 'make-admin') updateMutation.mutate({ id: user.id, data: { isAdmin: true } });
    else if (kind === 'remove-admin') updateMutation.mutate({ id: user.id, data: { isAdmin: false } });
    else updateMutation.mutate({ id: user.id, data: { isDisabled: true } });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users"
        actions={
          <Button variant="primary" onClick={openCreateModal}>
            Add user
          </Button>
        }
      />

      <Panel aria-busy={isLoading || isFetching || undefined}>
        <PanelHead>
          <Input
            type="search"
            label="Search users"
            hideLabel
            controlSize="sm"
            leftIcon={<Search />}
            placeholder="Search by email, name, or username..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(0); }}
            wrapperClassName="w-full sm:w-[320px]"
            autoCapitalize="none"
            spellCheck={false}
          />
          <span className="type-data text-text-muted" aria-live="polite">
            {isLoading ? 'Loading' : `${total.toLocaleString('en-US')} ${search ? 'matching' : total === 1 ? 'user' : 'users'}`}
          </span>
        </PanelHead>
        <Table className="min-w-[960px]">
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Roles</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>2FA</TableHead>
              <TableHead>Last login</TableHead>
              <TableHead>Created</TableHead>
              <TableHead actions>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableSkeleton columns={8} />
            ) : isError ? (
              <TableMessage columns={8}>
                <ErrorState
                  message="Users could not be loaded. The server did not respond."
                  onRetry={() => refetch()}
                  isRetrying={isFetching}
                />
              </TableMessage>
            ) : users.length === 0 ? (
              <TableMessage columns={8}>
                {search ? (
                  <EmptyState
                    message={`No users match "${search}".`}
                    action={<Button onClick={() => { setSearch(''); setPage(0); }}>Clear search</Button>}
                  />
                ) : (
                  <EmptyState message="No users." action={<Button onClick={openCreateModal}>Add user</Button>} />
                )}
              </TableMessage>
            ) : (
              users.map((user) => {
                const displayName = getUserDisplayName(user);
                return (
                  <TableRow key={user.id}>
                    <TableCell>
                      <span className="flex items-center gap-2">
                        <Avatar src={user.avatar_url} name={user.email} />
                        <span className="font-medium">{user.email}</span>
                        {user.is_admin && <Badge>Admin</Badge>}
                      </span>
                    </TableCell>
                    <TableCell>
                      {displayName || user.username ? (
                        <span className="flex items-center gap-2">
                          {displayName && <span>{displayName}</span>}
                          {user.username && <span className="type-data text-text-muted">@{user.username}</span>}
                        </span>
                      ) : (
                        <span className="text-text-subtle">Not set</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <span className="flex items-center gap-1" title={user.roles.join(', ') || undefined}>
                        {user.roles.length > 0 ? (
                          user.roles.slice(0, 2).map((role) => <Badge key={role}>{role}</Badge>)
                        ) : (
                          <span className="text-text-subtle">None</span>
                        )}
                        {user.roles.length > 2 && (
                          <Badge aria-label={`and ${user.roles.length - 2} more roles`}>+{user.roles.length - 2}</Badge>
                        )}
                      </span>
                    </TableCell>
                    <TableCell>
                      {user.is_disabled ? (
                        <Status tone="danger" icon={<CircleSlash />}>Disabled</Status>
                      ) : user.email_verified ? (
                        <Status tone="success" icon={<CircleCheck />}>Active</Status>
                      ) : (
                        <Status tone="warning" icon={<Clock />}>Pending</Status>
                      )}
                    </TableCell>
                    <TableCell>
                      {user.totp_enabled ? (
                        <Status tone="success" icon={<CircleCheck />}>Enabled</Status>
                      ) : (
                        <Status tone="off">Off</Status>
                      )}
                    </TableCell>
                    <TableCell className="type-data text-text-muted">
                      {user.last_login_at ? formatRelativeTime(user.last_login_at) : 'Never'}
                    </TableCell>
                    <TableCell className="type-data text-text-muted">{formatDate(user.created_at)}</TableCell>
                    <TableCell actions>
                      <Menu
                        label={`Actions for ${user.email}`}
                        trigger={(props) => (
                          <IconButton
                            size="sm"
                            label={`Actions for ${user.email}`}
                            icon={<Ellipsis aria-hidden="true" />}
                            {...props}
                          />
                        )}
                        items={[
                          { id: 'edit', label: 'Edit profile', onSelect: () => openEditModal(user) },
                          { id: 'roles', label: 'Manage roles', onSelect: () => openRolesModal(user) },
                          user.is_admin
                            ? {
                                id: 'admin',
                                label: 'Remove admin',
                                onSelect: () => setPendingChange({ kind: 'remove-admin', user }),
                              }
                            : {
                                id: 'admin',
                                label: 'Make admin',
                                onSelect: () => setPendingChange({ kind: 'make-admin', user }),
                              },
                          user.is_disabled
                            ? {
                                id: 'disabled',
                                label: 'Enable account',
                                onSelect: () => updateMutation.mutate({ id: user.id, data: { isDisabled: false } }),
                              }
                            : {
                                id: 'disabled',
                                label: 'Disable account',
                                onSelect: () => setPendingChange({ kind: 'disable', user }),
                              },
                          {
                            id: 'delete',
                            label: 'Delete user',
                            tone: 'danger',
                            separated: true,
                            onSelect: () => { setSelectedUser(user); setShowDeleteModal(true); },
                          },
                        ]}
                      />
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>

        <Pagination page={page} pageSize={20} total={total} onPageChange={setPage} />
      </Panel>

      {/* Create user */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Add user"
        footer={
          <>
            <Button onClick={() => setShowCreateModal(false)}>Cancel</Button>
            <Button
              type="submit"
              form="create-user-form"
              variant="solid"
              isLoading={createMutation.isPending}
              loadingLabel="Creating user"
            >
              Create user
            </Button>
          </>
        }
      >
        <form
          id="create-user-form"
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate(newUser);
          }}
          className="grid gap-6"
        >
          {createMutation.isError && (
            <Alert variant="danger">
              The user was not created. {getErrorMessage(createMutation.error, 'Check the fields and try again.')}
            </Alert>
          )}

          <section aria-labelledby="create-user-account" className="grid gap-4">
            <h3 id="create-user-account" className="type-label">
              Account
            </h3>
            <Input
              label="Email"
              type="email"
              name="new-user-email"
              autoComplete="off"
              value={newUser.email}
              onChange={(e) => setNewUser((u) => ({ ...u, email: e.target.value }))}
              required
              placeholder="user@example.com"
            />
            <PasswordInput
              label="Password"
              name="new-user-password"
              autoComplete="new-password"
              value={newUser.password}
              onChange={(e) => setNewUser((u) => ({ ...u, password: e.target.value }))}
              required
              minLength={8}
              placeholder="Minimum 8 characters"
              hint="At least 8 characters. Share it with the user over a secure channel."
            />
            <Checkbox
              checked={newUser.isAdmin}
              onChange={(e) => setNewUser((u) => ({ ...u, isAdmin: e.target.checked }))}
              label="Administrator"
              description="Full access to all admin features"
            />
          </section>

          <section aria-labelledby="create-user-profile" className="grid gap-4 border-t pt-4">
            <h3 id="create-user-profile" className="type-label">
              Profile, optional
            </h3>
            <Input
              label="Username"
              placeholder="johndoe"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={newUser.username}
              onChange={(e) => setNewUser((u) => ({ ...u, username: e.target.value }))}
            />
            <Input
              label="Display name"
              placeholder="John Doe"
              autoComplete="off"
              value={newUser.displayName}
              onChange={(e) => setNewUser((u) => ({ ...u, displayName: e.target.value }))}
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="First name"
                autoComplete="off"
                value={newUser.firstName}
                onChange={(e) => setNewUser((u) => ({ ...u, firstName: e.target.value }))}
              />
              <Input
                label="Last name"
                autoComplete="off"
                value={newUser.lastName}
                onChange={(e) => setNewUser((u) => ({ ...u, lastName: e.target.value }))}
              />
            </div>
          </section>
        </form>
      </Modal>

      {/* Edit profile */}
      <Modal
        isOpen={showEditModal}
        onClose={() => { setShowEditModal(false); setSelectedUser(null); }}
        title={`Edit profile of ${selectedUser?.email}`}
        footer={
          <>
            <Button onClick={() => { setShowEditModal(false); setSelectedUser(null); }}>Cancel</Button>
            <Button
              type="submit"
              form="edit-user-form"
              variant="solid"
              isLoading={updateProfileMutation.isPending}
              loadingLabel="Saving"
            >
              Save changes
            </Button>
          </>
        }
      >
        <form
          id="edit-user-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (selectedUser) {
              updateProfileMutation.mutate({ id: selectedUser.id, data: editProfile });
            }
          }}
          className="grid gap-4"
        >
          {updateProfileMutation.isError && (
            <Alert variant="danger">
              The profile was not saved. {getErrorMessage(updateProfileMutation.error, 'Check the fields and try again.')}
            </Alert>
          )}
          <Input
            label="Username"
            placeholder="johndoe"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={editProfile.username}
            onChange={(e) => setEditProfile((p) => ({ ...p, username: e.target.value }))}
          />
          <Input
            label="Display name"
            placeholder="John Doe"
            autoComplete="off"
            value={editProfile.display_name}
            onChange={(e) => setEditProfile((p) => ({ ...p, display_name: e.target.value }))}
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="First name"
              autoComplete="off"
              value={editProfile.first_name}
              onChange={(e) => setEditProfile((p) => ({ ...p, first_name: e.target.value }))}
            />
            <Input
              label="Last name"
              autoComplete="off"
              value={editProfile.last_name}
              onChange={(e) => setEditProfile((p) => ({ ...p, last_name: e.target.value }))}
            />
          </div>
          <Input
            label="Phone"
            type="tel"
            autoComplete="off"
            value={editProfile.phone}
            onChange={(e) => setEditProfile((p) => ({ ...p, phone: e.target.value }))}
          />
          <Textarea
            label="Bio"
            rows={3}
            value={editProfile.bio}
            onChange={(e) => setEditProfile((p) => ({ ...p, bio: e.target.value }))}
            placeholder="A short bio..."
          />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Locale"
              placeholder="en"
              autoComplete="off"
              mono
              value={editProfile.locale}
              onChange={(e) => setEditProfile((p) => ({ ...p, locale: e.target.value }))}
            />
            <Input
              label="Timezone"
              placeholder="UTC"
              autoComplete="off"
              mono
              value={editProfile.timezone}
              onChange={(e) => setEditProfile((p) => ({ ...p, timezone: e.target.value }))}
            />
          </div>
        </form>
      </Modal>

      {/* Manage roles */}
      <Modal
        isOpen={showRolesModal}
        onClose={() => { setShowRolesModal(false); setSelectedUser(null); }}
        title={`Roles of ${selectedUser?.email}`}
        footer={
          <Button variant="solid" onClick={() => { setShowRolesModal(false); setSelectedUser(null); }}>
            Close
          </Button>
        }
      >
        {rolesLoading ? (
          <div className="grid gap-4" aria-busy="true">
            <Skeleton className="w-1/2" />
            <Skeleton className="w-3/4" />
            <Skeleton className="w-1/2" />
          </div>
        ) : roles.length === 0 ? (
          <EmptyState message="No roles are defined on this server." />
        ) : (
          <ul>
            {roles.map((role) => {
              const hasRole = liveSelectedUser?.roles.includes(role.name);
              const busy =
                (assignRoleMutation.isPending && assignRoleMutation.variables?.roleId === role.id) ||
                (removeRoleMutation.isPending && removeRoleMutation.variables?.roleId === role.id);
              return (
                <li key={role.id} className="flex items-center justify-between gap-4 border-b py-2 first:border-t">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 font-medium">
                      {role.name}
                      {hasRole && <Status tone="success" icon={<CircleCheck />}>Assigned</Status>}
                    </p>
                    {role.description && <p className="text-small text-text-muted">{role.description}</p>}
                  </div>
                  <Button
                    size="sm"
                    variant={hasRole ? 'danger' : 'default'}
                    aria-label={`${hasRole ? 'Remove' : 'Assign'} role ${role.name}`}
                    onClick={() => {
                      if (liveSelectedUser) {
                        if (hasRole) {
                          removeRoleMutation.mutate({ userId: liveSelectedUser.id, roleId: role.id });
                        } else {
                          assignRoleMutation.mutate({ userId: liveSelectedUser.id, roleId: role.id });
                        }
                      }
                    }}
                    isLoading={busy}
                    loadingLabel={hasRole ? 'Removing' : 'Assigning'}
                    disabled={(assignRoleMutation.isPending || removeRoleMutation.isPending) && !busy}
                  >
                    {hasRole ? 'Remove role' : 'Assign role'}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </Modal>

      {/* Admin / disable confirmation */}
      <ConfirmDialog
        isOpen={Boolean(pendingChange)}
        onClose={() => setPendingChange(null)}
        onConfirm={applyPendingChange}
        title={pendingChange ? confirmCopy[pendingChange.kind].title(pendingChange.user.email) : ''}
        description={pendingChange ? confirmCopy[pendingChange.kind].body : ''}
        confirmLabel={pendingChange ? confirmCopy[pendingChange.kind].action : 'Confirm change'}
        confirmingLabel={pendingChange ? confirmCopy[pendingChange.kind].working : 'Saving'}
        tone={pendingChange ? confirmCopy[pendingChange.kind].tone : 'neutral'}
        isLoading={updateMutation.isPending}
      />

      {/* Delete user */}
      <ConfirmDialog
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={() => selectedUser && deleteMutation.mutate(selectedUser.id)}
        title={`Delete user ${selectedUser?.email}`}
        description="The account and its sessions are removed. This cannot be undone."
        confirmLabel="Delete user"
        confirmingLabel="Deleting user"
        tone="irreversible"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
