import * as React from 'react';
import { useTranslation } from 'react-i18next';
import {
  NAVIGATION_GROUPS,
  PROTECTED_ADMIN_ONLY_ROUTES,
  ROUTE_DEFINITIONS,
  type DemoUser,
  type RouteId,
} from '@shared/index';
import { erpService } from '@/services/erpService';
import { createRequestId } from '@/lib/utils';
import { useAppStore } from '@/store/useAppStore';
import { PageHeader } from '@/components/common/PageHeader';
import { Panel } from '@/components/common/Panel';
import { FormField } from '@/components/common/FormField';
import { Select } from '@/components/ui/select';
import { Button } from '@/components/ui/button';

export function PrivilegesPage() {
  const { t } = useTranslation();
  const showToast = useAppStore((s) => s.showToast);

  const [users, setUsers] = React.useState<DemoUser[]>([]);
  const [selectedUserId, setSelectedUserId] = React.useState('');
  const [selectedRoutes, setSelectedRoutes] = React.useState<Set<RouteId>>(new Set());
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);

  const selectableUsers = React.useMemo(
    () => users.filter((u) => !u.isProtectedOwner && u.id !== 'owner'),
    [users],
  );

  const assignableGroups = React.useMemo(
    () =>
      NAVIGATION_GROUPS.map((g) => ({
        ...g,
        items: g.items.filter((r) => !PROTECTED_ADMIN_ONLY_ROUTES.has(r)),
      })).filter((g) => g.items.length > 0),
    [],
  );

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const res = await erpService.listUsers();
      if (res.ok) {
        setUsers(res.data);
        const nonOwners = res.data.filter((u) => !u.isProtectedOwner && u.id !== 'owner');
        if (nonOwners.length > 0) {
          setSelectedUserId((prev) => {
            const target = nonOwners.find((u) => u.id === prev) ?? nonOwners[0]!;
            setSelectedRoutes(new Set(target.privileges));
            return target.id;
          });
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void loadData();
  }, [loadData]);

  function handleUserChange(uid: string) {
    setSelectedUserId(uid);
    const found = selectableUsers.find((u) => u.id === uid);
    setSelectedRoutes(new Set(found?.privileges ?? []));
  }

  function toggleRoute(routeId: RouteId) {
    setSelectedRoutes((prev) => {
      const next = new Set(prev);
      if (next.has(routeId)) next.delete(routeId);
      else next.add(routeId);
      return next;
    });
  }

  function selectAll() {
    const all = assignableGroups.flatMap((g) => g.items);
    setSelectedRoutes(new Set(all));
  }

  function clearAll() {
    setSelectedRoutes(new Set());
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedUserId) return;
    setSaving(true);
    try {
      const res = await erpService.saveUserPrivileges(
        {
          userId: selectedUserId,
          privileges: Array.from(selectedRoutes),
        },
        { requestId: createRequestId() },
      );
      if (!res.ok) {
        showToast(t(res.error.message, res.error.message), 'error');
        return;
      }
      showToast(t('common.savedSuccess'), 'success');
      await loadData();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader title={t('routes.privileges')} subtitle={t('utilities.privilegesSubtitle')} />

      <Panel title={t('routes.privileges')}>
        {loading ? (
          <div className="py-10 text-center text-[13px] text-muted">{t('common.loading')}</div>
        ) : selectableUsers.length === 0 ? (
          <div className="py-8 text-center text-[13px] text-muted">{t('utilities.createUserFirst')}</div>
        ) : (
          <form onSubmit={handleSave} className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <FormField label={t('utilities.selectUser')} htmlFor="priv-user" className="min-w-[260px]">
                <Select
                  id="priv-user"
                  value={selectedUserId}
                  onChange={(e) => handleUserChange(e.target.value)}
                >
                  {selectableUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {`${u.displayName} (@${u.username})`}
                    </option>
                  ))}
                </Select>
              </FormField>

              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" onClick={selectAll}>
                  {t('utilities.selectAll')}
                </Button>
                <Button type="button" size="sm" onClick={clearAll}>
                  {t('utilities.clearAll')}
                </Button>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {assignableGroups.map((group) => (
                <fieldset key={group.id} className="rounded-[6px] border border-line bg-brand-tint p-3">
                  <legend className="px-1.5 text-[12.5px] font-semibold text-table-head-text">
                    {t(group.labelKey)}
                  </legend>
                  <div className="mt-1 space-y-1.5">
                    {group.items.map((routeId) => {
                      const def = ROUTE_DEFINITIONS[routeId];
                      const checked = selectedRoutes.has(routeId);
                      return (
                        <label
                          key={routeId}
                          className="flex cursor-pointer items-center gap-2 text-[12.5px] text-ink"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRoute(routeId)}
                          />
                          <span>{t(def.labelKey)}</span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              ))}
            </div>

            <div>
              <Button type="submit" variant="primary" disabled={saving}>
                {t('common.save')}
              </Button>
            </div>
          </form>
        )}
      </Panel>
    </div>
  );
}
