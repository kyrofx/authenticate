import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Search, Plus, MoreVertical, Shield, Ban, Trash2, Edit, Tags, User as UserIcon, Mail, Key } from 'lucide-react';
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
import type { User, Role } from '@/types';

export function UsersPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showRolesModal, setShowRolesModal] = useState(false);
  const [createTab, setCreateTab] = useState<'account' | 'profile'>('account');
  const [newUser, setNewUser] = useState({
    email: '',
    password: '',
    isAdmin: false,
    username: '',
    displayName: '',
    firstName: '',
    lastName: '',
  });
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

  const { data, isLoading } = useQuery({
    queryKey: ['users', search, page],
    queryFn: () => api.admin.users.list({ search, limit: 20, offset: page * 20 }),
  });

  const { data: rolesData } = useQuery({
    queryKey: ['roles'],
    queryFn: () => api.admin.roles.list(),
  });

  const createMutation = useMutation({
    mutationFn: (data: { email: string; password: string; isAdmin: boolean }) =>
      api.admin.users.create(data),
    onSuccess: async (user) => {
      // Update profile fields if any were provided
      const hasProfile = newUser.username || newUser.displayName || newUser.firstName || newUser.lastName;
      if (hasProfile) {
        await api.admin.users.updateProfile(user.id, {
          username: newUser.username || undefined,
          display_name: newUser.displayName || undefined,
          first_name: newUser.firstName || undefined,
          last_name: newUser.lastName || undefined,
        });
      }
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setShowCreateModal(false);
      setNewUser({ email: '', password: '', isAdmin: false, username: '', displayName: '', firstName: '', lastName: '' });
      setCreateTab('account');
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: { isAdmin?: boolean; isDisabled?: boolean } }) =>
      api.admin.users.update(id, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  });

  const updateProfileMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: typeof editProfile }) =>
      api.admin.users.updateProfile(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setShowEditModal(false);
      setSelectedUser(null);
    },
  });

  const assignRoleMutation = useMutation({
    mutationFn: ({ userId, roleId }: { userId: string; roleId: string }) =>
      api.admin.users.assignRole(userId, roleId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  });

  const removeRoleMutation = useMutation({
    mutationFn: ({ userId, roleId }: { userId: string; roleId: string }) =>
      api.admin.users.removeRole(userId, roleId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['users'] }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.admin.users.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      setShowDeleteModal(false);
      setSelectedUser(null);
    },
  });

  const users = data?.users || [];
  const total = data?.total || 0;
  const totalPages = Math.ceil(total / 20);
  const roles = rolesData?.roles || [];

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const openEditModal = (user: User) => {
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

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-serif">Users</h1>
          <p className="text-fg-muted mt-1">{total} registered users</p>
        </div>
        <Button onClick={() => { setNewUser({ email: '', password: '', isAdmin: false, username: '', displayName: '', firstName: '', lastName: '' }); setCreateTab('account'); setShowCreateModal(true); }}>
          <Plus className="h-4 w-4 mr-2" />
          Add User
        </Button>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-4">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-fg-subtle" />
              <Input
                type="search"
                placeholder="Search by email, name, or username..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(0); }}
                className="pl-9"
              />
            </div>
            <div className="flex items-center gap-2 text-sm text-fg-muted">
              <span>{total} total</span>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Roles</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>2FA</TableHead>
                <TableHead>Last Login</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="w-12"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-fg-muted">Loading...</TableCell>
                </TableRow>
              ) : users.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-fg-muted">No users found</TableCell>
                </TableRow>
              ) : (
                users.map((user) => {
                  const displayName = getUserDisplayName(user);
                  return (
                    <TableRow key={user.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          {user.avatar_url ? (
                            <img src={user.avatar_url} alt="" className="w-8 h-8 rounded-sm object-cover" />
                          ) : (
                            <div className="w-8 h-8 rounded-sm bg-accent-muted flex items-center justify-center text-accent text-sm font-medium">
                              {user.email[0].toUpperCase()}
                            </div>
                          )}
                          <div>
                            <p className="font-medium">{displayName || user.email}</p>
                            <div className="flex items-center gap-2 text-xs text-fg-muted">
                              {displayName && <span>{user.email}</span>}
                              {user.username && <span>@{user.username}</span>}
                              {user.is_admin && <Badge variant="default" className="text-xs py-0">Admin</Badge>}
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1">
                          {user.roles.length > 0 ? (
                            user.roles.slice(0, 2).map((role) => (
                              <Badge key={role} variant="muted" className="text-xs">{role}</Badge>
                            ))
                          ) : (
                            <span className="text-fg-subtle text-sm">None</span>
                          )}
                          {user.roles.length > 2 && (
                            <Badge variant="muted" className="text-xs">+{user.roles.length - 2}</Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        {user.is_disabled ? (
                          <Badge variant="error">Disabled</Badge>
                        ) : user.email_verified ? (
                          <Badge variant="success">Active</Badge>
                        ) : (
                          <Badge variant="warning">Pending</Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        {user.totp_enabled ? (
                          <Badge variant="success">Enabled</Badge>
                        ) : (
                          <Badge variant="muted">Off</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-fg-muted">
                        {user.last_login_at ? formatRelativeTime(user.last_login_at) : 'Never'}
                      </TableCell>
                      <TableCell className="text-fg-muted">
                        {formatDate(user.created_at)}
                      </TableCell>
                      <TableCell>
                        <UserRowMenu
                          user={user}
                          isOpen={openMenuId === user.id}
                          onToggle={() => setOpenMenuId(openMenuId === user.id ? null : user.id)}
                          onClose={() => setOpenMenuId(null)}
                          onEditProfile={() => { setOpenMenuId(null); openEditModal(user); }}
                          onManageRoles={() => { setOpenMenuId(null); openRolesModal(user); }}
                          onToggleAdmin={() => { setOpenMenuId(null); updateMutation.mutate({ id: user.id, data: { isAdmin: !user.is_admin } }); }}
                          onToggleDisabled={() => { setOpenMenuId(null); updateMutation.mutate({ id: user.id, data: { isDisabled: !user.is_disabled } }); }}
                          onDelete={() => { setOpenMenuId(null); setSelectedUser(user); setShowDeleteModal(true); }}
                        />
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
                Page {page + 1} of {totalPages} ({total} users)
              </p>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={page === 0}>
                  Previous
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))} disabled={page >= totalPages - 1}>
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Create User Modal */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Add User"
        description="Create a new user account"
        className="max-w-lg"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate(newUser);
          }}
          className="space-y-4"
        >
          <div className="flex border-b border-border-muted -mt-2 mb-4">
            <button
              type="button"
              onClick={() => setCreateTab('account')}
              className={`px-4 py-2 text-sm border-b-2 -mb-px transition-colors ${
                createTab === 'account' ? 'border-accent text-accent' : 'border-transparent text-fg-muted hover:text-fg'
              }`}
            >
              Account
            </button>
            <button
              type="button"
              onClick={() => setCreateTab('profile')}
              className={`px-4 py-2 text-sm border-b-2 -mb-px transition-colors ${
                createTab === 'profile' ? 'border-accent text-accent' : 'border-transparent text-fg-muted hover:text-fg'
              }`}
            >
              Profile
            </button>
          </div>

          {createTab === 'account' && (
            <div className="space-y-4">
              <Input
                label="Email"
                type="email"
                value={newUser.email}
                onChange={(e) => setNewUser((u) => ({ ...u, email: e.target.value }))}
                required
                placeholder="user@example.com"
              />
              <Input
                label="Password"
                type="password"
                value={newUser.password}
                onChange={(e) => setNewUser((u) => ({ ...u, password: e.target.value }))}
                required
                minLength={8}
                placeholder="Minimum 8 characters"
              />
              <label className="flex items-center gap-2 p-3 rounded border border-border-default bg-bg-subtle cursor-pointer hover:border-fg-subtle transition-colors">
                <input
                  type="checkbox"
                  checked={newUser.isAdmin}
                  onChange={(e) => setNewUser((u) => ({ ...u, isAdmin: e.target.checked }))}
                />
                <div>
                  <span className="text-sm font-medium">Administrator</span>
                  <p className="text-xs text-fg-muted">Full access to all admin features</p>
                </div>
              </label>
            </div>
          )}

          {createTab === 'profile' && (
            <div className="space-y-4">
              <p className="text-xs text-fg-muted">Optional profile information. Can be edited later.</p>
              <Input
                label="Username"
                placeholder="johndoe"
                value={newUser.username}
                onChange={(e) => setNewUser((u) => ({ ...u, username: e.target.value }))}
              />
              <Input
                label="Display Name"
                placeholder="John Doe"
                value={newUser.displayName}
                onChange={(e) => setNewUser((u) => ({ ...u, displayName: e.target.value }))}
              />
              <div className="grid grid-cols-2 gap-4">
                <Input
                  label="First Name"
                  value={newUser.firstName}
                  onChange={(e) => setNewUser((u) => ({ ...u, firstName: e.target.value }))}
                />
                <Input
                  label="Last Name"
                  value={newUser.lastName}
                  onChange={(e) => setNewUser((u) => ({ ...u, lastName: e.target.value }))}
                />
              </div>
            </div>
          )}

          <div className="flex justify-between gap-2 pt-4 border-t border-border-muted">
            <div>
              {createTab === 'account' && (
                <Button type="button" variant="ghost" onClick={() => setCreateTab('profile')}>
                  Add profile info...
                </Button>
              )}
              {createTab === 'profile' && (
                <Button type="button" variant="ghost" onClick={() => setCreateTab('account')}>
                  Back to account
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="secondary" onClick={() => setShowCreateModal(false)}>
                Cancel
              </Button>
              <Button type="submit" isLoading={createMutation.isPending}>
                Create User
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Edit Profile Modal */}
      <Modal
        isOpen={showEditModal}
        onClose={() => { setShowEditModal(false); setSelectedUser(null); }}
        title="Edit Profile"
        description={`Update profile for ${selectedUser?.email}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (selectedUser) {
              updateProfileMutation.mutate({ id: selectedUser.id, data: editProfile });
            }
          }}
          className="space-y-4"
        >
          <Input
            label="Username"
            placeholder="johndoe"
            value={editProfile.username}
            onChange={(e) => setEditProfile((p) => ({ ...p, username: e.target.value }))}
          />
          <Input
            label="Display Name"
            placeholder="John Doe"
            value={editProfile.display_name}
            onChange={(e) => setEditProfile((p) => ({ ...p, display_name: e.target.value }))}
          />
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="First Name"
              value={editProfile.first_name}
              onChange={(e) => setEditProfile((p) => ({ ...p, first_name: e.target.value }))}
            />
            <Input
              label="Last Name"
              value={editProfile.last_name}
              onChange={(e) => setEditProfile((p) => ({ ...p, last_name: e.target.value }))}
            />
          </div>
          <Input
            label="Phone"
            type="tel"
            value={editProfile.phone}
            onChange={(e) => setEditProfile((p) => ({ ...p, phone: e.target.value }))}
          />
          <div>
            <label className="block text-sm font-medium mb-2">Bio</label>
            <textarea
              className="w-full px-3 py-2 bg-bg-base border border-border rounded-sm focus:border-accent focus:ring-1 focus:ring-accent resize-none"
              rows={3}
              value={editProfile.bio}
              onChange={(e) => setEditProfile((p) => ({ ...p, bio: e.target.value }))}
              placeholder="A short bio..."
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Locale"
              placeholder="en"
              value={editProfile.locale}
              onChange={(e) => setEditProfile((p) => ({ ...p, locale: e.target.value }))}
            />
            <Input
              label="Timezone"
              placeholder="UTC"
              value={editProfile.timezone}
              onChange={(e) => setEditProfile((p) => ({ ...p, timezone: e.target.value }))}
            />
          </div>
          <div className="flex justify-end gap-2 pt-4 border-t border-border-muted">
            <Button type="button" variant="secondary" onClick={() => { setShowEditModal(false); setSelectedUser(null); }}>
              Cancel
            </Button>
            <Button type="submit" isLoading={updateProfileMutation.isPending}>
              Save Changes
            </Button>
          </div>
        </form>
      </Modal>

      {/* Manage Roles Modal */}
      <Modal
        isOpen={showRolesModal}
        onClose={() => { setShowRolesModal(false); setSelectedUser(null); }}
        title="Manage Roles"
        description={`Assign roles to ${selectedUser?.email}`}
      >
        <div className="space-y-4">
          {roles.length === 0 ? (
            <p className="text-fg-muted text-center py-4">No roles available</p>
          ) : (
            <div className="space-y-2">
              {roles.map((role) => {
                const hasRole = selectedUser?.roles.includes(role.name);
                return (
                  <div
                    key={role.id}
                    className={`flex items-center justify-between p-3 rounded border transition-colors ${
                      hasRole ? 'bg-accent-muted/30 border-accent' : 'bg-bg-subtle border-border'
                    }`}
                  >
                    <div>
                      <p className="font-medium text-sm">{role.name}</p>
                      {role.description && <p className="text-xs text-fg-muted">{role.description}</p>}
                    </div>
                    <Button
                      variant={hasRole ? 'secondary' : 'primary'}
                      size="sm"
                      onClick={() => {
                        if (selectedUser) {
                          if (hasRole) {
                            removeRoleMutation.mutate({ userId: selectedUser.id, roleId: role.id });
                          } else {
                            assignRoleMutation.mutate({ userId: selectedUser.id, roleId: role.id });
                          }
                        }
                      }}
                      isLoading={assignRoleMutation.isPending || removeRoleMutation.isPending}
                    >
                      {hasRole ? 'Remove' : 'Assign'}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
          <div className="flex justify-end pt-4 border-t border-border-muted">
            <Button variant="secondary" onClick={() => { setShowRolesModal(false); setSelectedUser(null); }}>
              Done
            </Button>
          </div>
        </div>
      </Modal>

      {/* Delete User Modal */}
      <Modal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        title="Delete User"
        description={`Are you sure you want to delete ${selectedUser?.email}? This action cannot be undone.`}
      >
        <div className="flex justify-end gap-2 pt-4">
          <Button variant="secondary" onClick={() => setShowDeleteModal(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => selectedUser && deleteMutation.mutate(selectedUser.id)}
            isLoading={deleteMutation.isPending}
          >
            Delete
          </Button>
        </div>
      </Modal>
    </div>
  );
}

function UserRowMenu({
  user,
  isOpen,
  onToggle,
  onClose,
  onEditProfile,
  onManageRoles,
  onToggleAdmin,
  onToggleDisabled,
  onDelete,
}: {
  user: User;
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  onEditProfile: () => void;
  onManageRoles: () => void;
  onToggleAdmin: () => void;
  onToggleDisabled: () => void;
  onDelete: () => void;
}) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: 0, left: 0 });

  useEffect(() => {
    if (isOpen && btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      setPos({ top: rect.bottom + 4, left: rect.right - 192 });
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (
        menuRef.current && !menuRef.current.contains(e.target as Node) &&
        btnRef.current && !btnRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [isOpen, onClose]);

  return (
    <>
      <button ref={btnRef} onClick={onToggle} className="p-1 hover:bg-bg-subtle rounded-sm">
        <MoreVertical className="h-4 w-4 text-fg-muted" />
      </button>
      {isOpen &&
        createPortal(
          <div
            ref={menuRef}
            className="fixed w-48 bg-bg-elevated border border-border rounded-md shadow-lg z-50"
            style={{ top: pos.top, left: pos.left }}
          >
            <button onClick={onEditProfile} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-left hover:bg-bg-subtle">
              <Edit className="h-4 w-4" /> Edit Profile
            </button>
            <button onClick={onManageRoles} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-left hover:bg-bg-subtle">
              <Tags className="h-4 w-4" /> Manage Roles
            </button>
            <button onClick={onToggleAdmin} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-left hover:bg-bg-subtle">
              <Shield className="h-4 w-4" /> {user.is_admin ? 'Remove Admin' : 'Make Admin'}
            </button>
            <button onClick={onToggleDisabled} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-left hover:bg-bg-subtle">
              <Ban className="h-4 w-4" /> {user.is_disabled ? 'Enable' : 'Disable'}
            </button>
            <div className="border-t border-border-muted" />
            <button onClick={onDelete} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-left text-error hover:bg-bg-subtle">
              <Trash2 className="h-4 w-4" /> Delete
            </button>
          </div>,
          document.body
        )}
    </>
  );
}
