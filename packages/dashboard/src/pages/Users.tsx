import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Search,
  Plus,
  MoreVertical,
  Shield,
  ShieldOff,
  Ban,
  Trash2,
  Pencil,
  Tags,
  Users as UsersIcon,
  CircleCheck,
  CircleSlash,
  Clock,
  RotateCcw,
} from 'lucide-react';
import {
  Alert,
  Avatar,
  Button,
  IconButton,
  Input,
  PasswordInput,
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
  Menu,
  PageHeader,
  Spinner,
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
          toast.error('User created, but the profile was not saved', {
            description: getErrorMessage(err, 'Open the user and edit the profile to try again.'),
          });
        }
      }
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setShowCreateModal(false);
      setNewUser({ ...EMPTY_NEW_USER });
      if (profileSaved) toast.success('User created', { description: user.email });
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: { isAdmin?: boolean; isDisabled?: boolean } }) =>
      api.admin.users.update(id, data),
    onSuccess: (_result, variables) => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setPendingChange(null);
      if (variables.data.isAdmin === true) toast.success('Admin access granted');
      else if (variables.data.isAdmin === false) toast.success('Admin access removed');
      else if (variables.data.isDisabled === true) toast.success('Account disabled');
      else toast.success('Account enabled');
    },
    onError: (err) => {
      setPendingChange(null);
      toast.error('Could not update the user', { description: getErrorMessage(err, 'Try again.') });
    },
  });

  const updateProfileMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: typeof editProfile }) =>
      api.admin.users.updateProfile(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setShowEditModal(false);
      setSelectedUser(null);
      toast.success('Profile saved');
    },
  });

  const assignRoleMutation = useMutation({
    mutationFn: ({ userId, roleId }: { userId: string; roleId: string }) =>
      api.admin.users.assignRole(userId, roleId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success('Role assigned');
    },
    onError: (err) => toast.error('Could not assign the role', { description: getErrorMessage(err, 'Try again.') }),
  });

  const removeRoleMutation = useMutation({
    mutationFn: ({ userId, roleId }: { userId: string; roleId: string }) =>
      api.admin.users.removeRole(userId, roleId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success('Role removed');
    },
    onError: (err) => toast.error('Could not remove the role', { description: getErrorMessage(err, 'Try again.') }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.admin.users.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setShowDeleteModal(false);
      setSelectedUser(null);
      toast.success('User deleted');
    },
    onError: (err) => {
      setShowDeleteModal(false);
      toast.error('Could not delete the user', { description: getErrorMessage(err, 'Try again.') });
    },
  });

  const users = data?.users || [];
  const total = data?.total || 0;
  const totalPages = Math.ceil(total / 20);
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

  const confirmCopy: Record<PendingChange['kind'], { title: string; body: (email: string) => string; action: string }> = {
    'make-admin': {
      title: 'Make this user an administrator?',
      body: (email) => `${email} will get full access to this dashboard, including users, clients, API keys and settings.`,
      action: 'Make admin',
    },
    'remove-admin': {
      title: 'Remove administrator access?',
      body: (email) => `${email} will lose access to this dashboard and keep their regular account.`,
      action: 'Remove admin',
    },
    disable: {
      title: 'Disable this account?',
      body: (email) => `${email} will not be able to sign in until the account is enabled again.`,
      action: 'Disable account',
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
        description={isLoading ? 'Everyone with an account.' : `${total} registered ${total === 1 ? 'user' : 'users'}`}
        actions={
          <Button icon={<Plus />} onClick={openCreateModal}>
            Add user
          </Button>
        }
      />

      <Card>
        <CardHeader className="flex flex-wrap items-center justify-between gap-3">
          <Input
            type="search"
            label="Search users"
            hideLabel
            leftIcon={<Search />}
            placeholder="Search by email, name, or username..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(0); }}
            wrapperClassName="w-full sm:max-w-sm"
            autoCapitalize="none"
            spellCheck={false}
          />
          <p className="tabular flex items-center text-xs text-fg-subtle" aria-live="polite">
            {isLoading ? 'Loading users' : `${total} ${search ? 'matching' : 'total'}`}
            {isFetching && !isLoading && <Spinner className="ml-2 h-3 w-3" label="Refreshing" />}
          </p>
        </CardHeader>
        <CardContent className="px-0 pb-0 sm:px-0 sm:pb-0">
          <Table className="min-w-[52rem]">
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Roles</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>2FA</TableHead>
                <TableHead>Last login</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="w-12">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableSkeleton columns={7} />
              ) : isError ? (
                <TableMessage columns={7}>
                  <ErrorState title="Users did not load" onRetry={() => refetch()} isRetrying={isFetching} />
                </TableMessage>
              ) : users.length === 0 ? (
                <TableMessage columns={7}>
                  {search ? (
                    <EmptyState
                      icon={<Search />}
                      title="No users match this search"
                      description={`Nothing found for "${search}". Search covers email, name and username.`}
                      action={
                        <Button variant="secondary" size="sm" onClick={() => { setSearch(''); setPage(0); }}>
                          Clear search
                        </Button>
                      }
                    />
                  ) : (
                    <EmptyState
                      icon={<UsersIcon />}
                      title="No users yet"
                      description="Add the first account here, or send an invite link from the Invites page."
                      action={
                        <Button icon={<Plus />} onClick={openCreateModal}>
                          Add user
                        </Button>
                      }
                    />
                  )}
                </TableMessage>
              ) : (
                users.map((user) => {
                  const displayName = getUserDisplayName(user);
                  return (
                    <TableRow key={user.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <Avatar src={user.avatar_url} name={user.email} />
                          <div className="min-w-0">
                            <p className="flex items-center gap-2 font-medium text-fg">
                              <span className="truncate">{displayName || user.email}</span>
                              {user.is_admin && <Badge variant="default" icon={<Shield />}>Admin</Badge>}
                            </p>
                            {(displayName || user.username) && (
                              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-fg-muted">
                                {displayName && <span className="truncate">{user.email}</span>}
                                {user.username && <span className="text-fg-subtle">@{user.username}</span>}
                              </p>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1" title={user.roles.join(', ') || undefined}>
                          {user.roles.length > 0 ? (
                            user.roles.slice(0, 2).map((role) => (
                              <Badge key={role} variant="muted">{role}</Badge>
                            ))
                          ) : (
                            <span className="text-fg-subtle">None</span>
                          )}
                          {user.roles.length > 2 && (
                            <Badge variant="muted" aria-label={`and ${user.roles.length - 2} more roles`}>
                              +{user.roles.length - 2}
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        {user.is_disabled ? (
                          <Badge variant="error" icon={<CircleSlash />}>Disabled</Badge>
                        ) : user.email_verified ? (
                          <Badge variant="success" icon={<CircleCheck />}>Active</Badge>
                        ) : (
                          <Badge variant="warning" icon={<Clock />}>Pending</Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        {user.totp_enabled ? (
                          <Badge variant="success" icon={<CircleCheck />}>Enabled</Badge>
                        ) : (
                          <Badge variant="muted">Off</Badge>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-fg-muted">
                        {user.last_login_at ? formatRelativeTime(user.last_login_at) : 'Never'}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-fg-muted">
                        {formatDate(user.created_at)}
                      </TableCell>
                      <TableCell>
                        <Menu
                          label={`Actions for ${user.email}`}
                          trigger={(props) => (
                            <IconButton size="sm" label={`Actions for ${user.email}`} icon={<MoreVertical />} {...props} />
                          )}
                          items={[
                            { id: 'edit', label: 'Edit profile', icon: <Pencil />, onSelect: () => openEditModal(user) },
                            { id: 'roles', label: 'Manage roles', icon: <Tags />, onSelect: () => openRolesModal(user) },
                            user.is_admin
                              ? {
                                  id: 'admin',
                                  label: 'Remove admin',
                                  icon: <ShieldOff />,
                                  onSelect: () => setPendingChange({ kind: 'remove-admin', user }),
                                }
                              : {
                                  id: 'admin',
                                  label: 'Make admin',
                                  icon: <Shield />,
                                  onSelect: () => setPendingChange({ kind: 'make-admin', user }),
                                },
                            user.is_disabled
                              ? {
                                  id: 'disabled',
                                  label: 'Enable account',
                                  icon: <RotateCcw />,
                                  onSelect: () => updateMutation.mutate({ id: user.id, data: { isDisabled: false } }),
                                }
                              : {
                                  id: 'disabled',
                                  label: 'Disable account',
                                  icon: <Ban />,
                                  onSelect: () => setPendingChange({ kind: 'disable', user }),
                                },
                            {
                              id: 'delete',
                              label: 'Delete user',
                              icon: <Trash2 />,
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

          <Pagination page={page} totalPages={totalPages} total={total} noun="users" onPageChange={setPage} />
        </CardContent>
      </Card>

      {/* Create user */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Add user"
        description="Create a new user account"
        footer={
          <>
            <Button variant="secondary" onClick={() => setShowCreateModal(false)}>
              Cancel
            </Button>
            <Button type="submit" form="create-user-form" isLoading={createMutation.isPending}>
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
          className="space-y-6"
        >
          {createMutation.isError && (
            <Alert variant="error" title="The user was not created">
              {getErrorMessage(createMutation.error, 'Check the fields and try again.')}
            </Alert>
          )}

          <section aria-labelledby="create-user-account" className="space-y-4">
            <h3 id="create-user-account" className="font-sans text-sm font-medium tracking-normal text-fg">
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
              boxed
              checked={newUser.isAdmin}
              onChange={(e) => setNewUser((u) => ({ ...u, isAdmin: e.target.checked }))}
              label="Administrator"
              description="Full access to all admin features"
            />
          </section>

          <section aria-labelledby="create-user-profile" className="space-y-4 border-t border-border-muted pt-5">
            <div>
              <h3 id="create-user-profile" className="font-sans text-sm font-medium tracking-normal text-fg">
                Profile <span className="text-xs font-normal text-fg-subtle">optional</span>
              </h3>
              <p className="mt-0.5 text-xs text-fg-subtle">Optional profile information. Can be edited later.</p>
            </div>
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
        title="Edit profile"
        description={`Update profile for ${selectedUser?.email}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => { setShowEditModal(false); setSelectedUser(null); }}>
              Cancel
            </Button>
            <Button type="submit" form="edit-user-form" isLoading={updateProfileMutation.isPending}>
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
          className="space-y-4"
        >
          {updateProfileMutation.isError && (
            <Alert variant="error" title="The profile was not saved">
              {getErrorMessage(updateProfileMutation.error, 'Check the fields and try again.')}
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
              value={editProfile.locale}
              onChange={(e) => setEditProfile((p) => ({ ...p, locale: e.target.value }))}
            />
            <Input
              label="Timezone"
              placeholder="UTC"
              autoComplete="off"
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
        title="Manage roles"
        description={`Assign roles to ${selectedUser?.email}`}
        footer={
          <Button variant="secondary" onClick={() => { setShowRolesModal(false); setSelectedUser(null); }}>
            Done
          </Button>
        }
      >
        {rolesLoading ? (
          <div className="flex justify-center py-8">
            <Spinner label="Loading roles" />
          </div>
        ) : roles.length === 0 ? (
          <EmptyState
            icon={<Tags />}
            title="No roles available"
            description="Roles are defined on the server. Once they exist, you can assign them here."
            className="py-8"
          />
        ) : (
          <ul className="space-y-2">
            {roles.map((role) => {
              const hasRole = liveSelectedUser?.roles.includes(role.name);
              const busy =
                (assignRoleMutation.isPending && assignRoleMutation.variables?.roleId === role.id) ||
                (removeRoleMutation.isPending && removeRoleMutation.variables?.roleId === role.id);
              return (
                <li
                  key={role.id}
                  className={`flex items-center justify-between gap-3 rounded-md border px-3 py-2.5 transition-colors ${
                    hasRole ? 'border-accent-border bg-accent-muted' : 'border-border bg-bg-subtle'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-medium text-fg">
                      {role.name}
                      {hasRole && <Badge variant="default" icon={<CircleCheck />}>Assigned</Badge>}
                    </p>
                    {role.description && <p className="mt-0.5 text-xs text-fg-muted">{role.description}</p>}
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="shrink-0"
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
                    disabled={(assignRoleMutation.isPending || removeRoleMutation.isPending) && !busy}
                  >
                    {hasRole ? 'Remove' : 'Assign'}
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
        title={pendingChange ? confirmCopy[pendingChange.kind].title : ''}
        description={pendingChange ? confirmCopy[pendingChange.kind].body(pendingChange.user.email) : undefined}
        confirmLabel={pendingChange ? confirmCopy[pendingChange.kind].action : 'Confirm'}
        destructive={pendingChange?.kind !== 'make-admin'}
        isLoading={updateMutation.isPending}
      />

      {/* Delete user */}
      <ConfirmDialog
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        onConfirm={() => selectedUser && deleteMutation.mutate(selectedUser.id)}
        title="Delete user?"
        description={`Are you sure you want to delete ${selectedUser?.email}? This action cannot be undone.`}
        confirmLabel="Delete user"
        destructive
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
