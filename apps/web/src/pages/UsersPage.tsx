import { hasPermission } from '@cryptoarm/contracts';
import { useCallback, useState } from 'react';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';
import { CreateUserForm } from '../components/CreateUserForm';
import { useTranslation } from 'react-i18next';
import { usersApi } from '../api/usersApi';
import { useAuth } from '../auth/AuthProvider';
import { InfiniteList } from '../components/InfiniteList';
import { UserRow } from '../components/UserRow';
import { PageTitle } from '../components/PageTitle';

export function UsersPage() {
  const { t } = useTranslation();
  const { token, user } = useAuth();
  const [listKey, setListKey] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);

  const allowed = user ? hasPermission(user.role, 'users.manage') : false;

  const fetchPage = useCallback(
    (args: { cursor: string | null; limit: number; q: string; signal: AbortSignal }) =>
      usersApi.list({ cursor: args.cursor, limit: args.limit, token, signal: args.signal }),
    [token],
  );

  const refreshList = useCallback(() => {
    setListKey((value) => value + 1);
  }, []);

  if (!user) {
    return <p role="status">{t('list.loading')}</p>;
  }

  if (!allowed) {
    return (
      <p className="alert" role="alert">
        {t('users.forbidden')}
      </p>
    );
  }

  return (
    <section>
      <div className="page-header">
        <div>
          <PageTitle icon="group">{t('users.title')}</PageTitle>
          <p className="muted">{t('users.lead')}</p>
        </div>
        <button type="button" className="primary" onClick={() => setCreateOpen(true)}>
          <Icon name="person_add" size={20} aria-hidden />
          {t('users.create')}
        </button>
      </div>
      <Modal open={createOpen} title={t('users.createTitle')} onClose={() => setCreateOpen(false)}>
        <CreateUserForm
          token={token}
          onCancel={() => setCreateOpen(false)}
          onCreated={() => {
            setCreateOpen(false);
            refreshList();
          }}
        />
      </Modal>
      <InfiniteList
        key={listKey}
        fetchPage={fetchPage}
        filterKey="users"
        filterBar={<></>}
        getItemKey={(item) => item.id}
        renderItem={(item) => (
          <UserRow user={item} currentUserId={user.id} token={token} onChanged={refreshList} />
        )}
        labels={{
          search: t('users.search'),
          empty: t('users.empty'),
          error: t('list.error'),
          loading: t('list.loading'),
          retry: t('list.retry'),
        }}
      />
    </section>
  );
}
