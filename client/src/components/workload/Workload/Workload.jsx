/**
 * Bigtech: workload timeline per manpower.
 *
 * Rows are people, columns are days. Cards sit on the day of their due date, so you can see
 * who is piled up when. Cards without a due date sit in "Tanpa deadline", overdue ones in
 * "Telat". Drag a card to another day to change its due date, or to another row to hand it
 * over to that person. The last row holds cards nobody is assigned to yet.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import classNames from 'classnames';
import { useSelector } from 'react-redux';
import { Icon, Loader } from 'semantic-ui-react';
import { addDays, differenceInCalendarDays, format, startOfDay, startOfWeek } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';

import selectors from '../../../selectors';
import socket from '../../../api/socket';
import Paths from '../../../constants/Paths';

import CardPanel from './CardPanel';
import ProjectFilter from './ProjectFilter';
import {
  DEFAULT_DUE_HOUR,
  formatDue,
  fromDayKey,
  getInitials,
  getProjectColor,
  toDayKey,
} from './helpers';

import styles from './Workload.module.scss';

const UNASSIGNED = 'unassigned';
const OVERDUE = 'overdue';
const NO_DATE = 'nodate';

const VISIBLE_CHIPS = 3;

const RANGE_OPTIONS = [
  { key: 7, value: 7, text: '1 mgg' },
  { key: 14, value: 14, text: '2 mgg' },
  { key: 28, value: 28, text: '4 mgg' },
  { key: 42, value: 42, text: '6 mgg' },
];

const SORT_OPTIONS = [
  { key: 'load', value: 'load', text: 'Beban' },
  { key: 'overdue', value: 'overdue', text: 'Telat' },
  { key: 'name', value: 'name', text: 'Nama' },
];

const transformData = (body) => ({
  ...body,
  cards: body.cards.map((card) => ({
    ...card,
    dueDate: card.dueDate ? new Date(card.dueDate) : null,
  })),
});

const Workload = React.memo(() => {
  const accessToken = useSelector(selectors.selectAccessToken);

  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [message, setMessage] = useState(null);

  const [rangeStart, setRangeStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [dayCount, setDayCount] = useState(14);
  const [excludedProjectIds, setExcludedProjectIds] = useState([]);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('load');
  const [showDone, setShowDone] = useState(false);
  const [hideIdle, setHideIdle] = useState(false);
  const [expandedCells, setExpandedCells] = useState({});
  const [selectedCardId, setSelectedCardId] = useState(null);
  const [dragging, setDragging] = useState(null);
  const [dragOverKey, setDragOverKey] = useState(null);
  const [viewMode, setViewMode] = useState(null);
  const [listUserId, setListUserId] = useState(null);

  const headers = useMemo(() => ({ Authorization: `Bearer ${accessToken}` }), [accessToken]);

  const showMessage = useCallback((text, type = 'error') => {
    setMessage({ text, type, at: Date.now() });
  }, []);

  useEffect(() => {
    if (!message) {
      return undefined;
    }
    const timeout = setTimeout(() => setMessage(null), 6000);
    return () => clearTimeout(timeout);
  }, [message]);

  const fetchData = useCallback(async () => {
    try {
      const body = await socket.get('/workload', undefined, headers);
      setData(transformData(body));
    } catch (error) {
      showMessage(`Gagal ambil data workload${error && error.message ? `: ${error.message}` : ''}`);
    } finally {
      setIsLoading(false);
    }
  }, [headers, showMessage]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const today = useMemo(() => startOfDay(new Date()), []);

  const days = useMemo(
    () => Array.from({ length: dayCount }, (_, index) => addDays(rangeStart, index)),
    [rangeStart, dayCount],
  );

  const rangeEnd = days[days.length - 1];

  const usersById = useMemo(() => {
    const result = {};
    if (data) {
      data.users.forEach((user) => {
        result[user.id] = user;
      });
    }
    return result;
  }, [data]);

  const projectOptions = useMemo(() => {
    if (!data) {
      return [];
    }
    const seen = {};
    data.cards.forEach((card) => {
      seen[card.projectId] = card.projectName;
    });
    return Object.entries(seen)
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([id, name]) => ({ id, name }));
  }, [data]);

  const filteredCards = useMemo(() => {
    if (!data) {
      return [];
    }
    const query = search.trim().toLowerCase();
    return data.cards.filter((card) => {
      if (!showDone && card.isDone) {
        return false;
      }
      if (excludedProjectIds.includes(card.projectId)) {
        return false;
      }
      if (
        query &&
        ![card.name, card.boardName, card.projectName, card.listName]
          .join(' ')
          .toLowerCase()
          .includes(query)
      ) {
        return false;
      }
      return true;
    });
  }, [data, search, showDone, excludedProjectIds]);

  const rows = useMemo(() => {
    if (!data) {
      return [];
    }

    const knownUserIds = new Set(data.users.map((user) => user.id));

    const buildRow = (id, name, user, cards) => {
      const buckets = { [OVERDUE]: [], [NO_DATE]: [] };
      let later = 0;
      let open = 0;
      let overdue = 0;
      let next7 = 0;

      cards.forEach((card) => {
        if (!card.isDone) {
          open += 1;
        }

        if (!card.dueDate) {
          if (!card.isDone) {
            buckets[NO_DATE].push(card);
          }
          return;
        }

        const dueDay = startOfDay(card.dueDate);
        const diff = differenceInCalendarDays(dueDay, today);

        if (!card.isDone && diff < 0) {
          overdue += 1;
        }
        if (!card.isDone && diff >= 0 && diff < 7) {
          next7 += 1;
        }

        if (dueDay >= rangeStart && dueDay <= rangeEnd) {
          const key = toDayKey(dueDay);
          (buckets[key] = buckets[key] || []).push(card);
        } else if (!card.isDone && diff < 0) {
          buckets[OVERDUE].push(card);
        } else if (dueDay > rangeEnd && !card.isDone) {
          later += 1;
        }
      });

      Object.values(buckets).forEach((bucket) =>
        bucket.sort((a, b) => (a.dueDate || 0) - (b.dueDate || 0)),
      );

      return { id, name, user, buckets, stats: { open, overdue, next7, later }, cards };
    };

    const result = data.users.map((user) =>
      buildRow(
        user.id,
        user.name,
        user,
        filteredCards.filter((card) => card.memberIds.includes(user.id)),
      ),
    );

    const sorters = {
      load: (a, b) => b.stats.open - a.stats.open || a.name.localeCompare(b.name),
      overdue: (a, b) =>
        b.stats.overdue - a.stats.overdue ||
        b.stats.open - a.stats.open ||
        a.name.localeCompare(b.name),
      name: (a, b) => a.name.localeCompare(b.name),
    };

    let sorted = result.sort(sorters[sortBy]);

    if (hideIdle) {
      sorted = sorted.filter((row) => row.stats.open > 0);
    }

    if (data.isAdmin) {
      sorted.push(
        buildRow(
          UNASSIGNED,
          'Belum di-assign',
          null,
          filteredCards.filter(
            (card) => !card.memberIds.some((memberId) => knownUserIds.has(memberId)),
          ),
        ),
      );
    }

    return sorted;
  }, [data, filteredCards, today, rangeStart, rangeEnd, sortBy, hideIdle]);

  const effectiveViewMode = viewMode || (data && data.isAdmin ? 'timeline' : 'list');
  const effectiveListUserId = listUserId || (data ? data.currentUserId : null);

  const listGroups = useMemo(() => {
    if (!data || !effectiveListUserId) {
      return [];
    }

    const groups = [
      { key: 'overdue', title: 'Telat', className: styles.groupOverdue, cards: [] },
      { key: 'today', title: 'Hari ini', cards: [] },
      { key: 'week', title: '7 hari ke depan', cards: [] },
      { key: 'later', title: 'Nanti', cards: [] },
      { key: 'nodate', title: 'Tanpa deadline', cards: [] },
      { key: 'done', title: 'Done', className: styles.groupDone, cards: [] },
    ];
    const byKey = Object.fromEntries(groups.map((group) => [group.key, group]));

    filteredCards
      .filter((card) =>
        effectiveListUserId === UNASSIGNED
          ? !card.memberIds.some((memberId) => usersById[memberId])
          : card.memberIds.includes(effectiveListUserId),
      )
      .forEach((card) => {
        if (card.isDone) {
          byKey.done.cards.push(card);
        } else if (!card.dueDate) {
          byKey.nodate.cards.push(card);
        } else {
          const diff = differenceInCalendarDays(card.dueDate, today);
          if (diff < 0) {
            byKey.overdue.cards.push(card);
          } else if (diff === 0) {
            byKey.today.cards.push(card);
          } else if (diff < 7) {
            byKey.week.cards.push(card);
          } else {
            byKey.later.cards.push(card);
          }
        }
      });

    groups.forEach((group) => {
      group.cards.sort(
        (a, b) =>
          (a.dueDate ? a.dueDate.getTime() : Infinity) -
            (b.dueDate ? b.dueDate.getTime() : Infinity) ||
          a.projectName.localeCompare(b.projectName),
      );
    });

    return groups.filter((group) => group.cards.length > 0);
  }, [data, filteredCards, effectiveListUserId, usersById, today]);

  const listUserOptions = useMemo(() => {
    if (!data) {
      return [];
    }
    const options = [...data.users]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((user) => ({
        key: user.id,
        value: user.id,
        text: user.id === data.currentUserId ? `${user.name} (saya)` : user.name,
      }));
    if (data.isAdmin) {
      options.push({ key: UNASSIGNED, value: UNASSIGNED, text: 'Belum di-assign' });
    }
    return options;
  }, [data]);

  const selectedCard = useMemo(
    () => (data && selectedCardId ? data.cards.find((card) => card.id === selectedCardId) : null),
    [data, selectedCardId],
  );

  const canEditCard = useCallback(
    (card) => !!data && data.editableBoardIds.includes(card.boardId),
    [data],
  );

  const patchLocalCard = useCallback((cardId, patch) => {
    setData((prev) => ({
      ...prev,
      cards: prev.cards.map((card) => (card.id === cardId ? { ...card, ...patch } : card)),
    }));
  }, []);

  const applyChange = useCallback(
    async (card, { dueDate, addUserIds = [], removeUserIds = [] }) => {
      const isDueChanged =
        dueDate !== undefined &&
        (dueDate ? dueDate.getTime() : null) !== (card.dueDate ? card.dueDate.getTime() : null);

      const boardMemberIds = data.boardMembers[card.boardId] || [];
      const notMember = addUserIds.find((userId) => !boardMemberIds.includes(userId));
      if (notMember) {
        const user = usersById[notMember];
        showMessage(
          `${user ? user.name : 'User ini'} belum jadi member board "${card.boardName}" (${card.projectName}). Tambahkan dulu di pengaturan board.`,
        );
        return;
      }

      const nextMemberIds = card.memberIds
        .filter((userId) => !removeUserIds.includes(userId))
        .concat(addUserIds.filter((userId) => !card.memberIds.includes(userId)));

      patchLocalCard(card.id, {
        ...(isDueChanged && { dueDate }),
        memberIds: nextMemberIds,
      });

      try {
        if (isDueChanged) {
          await socket.patch(
            `/cards/${card.id}`,
            { dueDate: dueDate ? dueDate.toISOString() : null },
            headers,
          );
        }
        // eslint-disable-next-line no-restricted-syntax
        for (const userId of addUserIds) {
          if (!card.memberIds.includes(userId)) {
            // eslint-disable-next-line no-await-in-loop
            await socket.post(`/cards/${card.id}/card-memberships`, { userId }, headers);
          }
        }
        // eslint-disable-next-line no-restricted-syntax
        for (const userId of removeUserIds) {
          if (card.memberIds.includes(userId)) {
            // eslint-disable-next-line no-await-in-loop
            await socket.delete(
              `/cards/${card.id}/card-memberships/userId:${userId}`,
              undefined,
              headers,
            );
          }
        }
      } catch (error) {
        showMessage(
          `Gagal menyimpan perubahan "${card.name}"${error && error.message ? `: ${error.message}` : ''}`,
        );
        fetchData();
      }
    },
    [data, usersById, headers, patchLocalCard, showMessage, fetchData],
  );

  const handleDrop = useCallback(
    (toRowId, columnKey) => {
      setDragOverKey(null);
      if (!dragging) {
        return;
      }
      const { cardId, fromRowId } = dragging;
      setDragging(null);

      const card = data.cards.find((item) => item.id === cardId);
      if (!card || columnKey === OVERDUE) {
        return;
      }

      let dueDate;
      if (columnKey === NO_DATE) {
        dueDate = null;
      } else {
        const day = fromDayKey(columnKey);
        const hours = card.dueDate ? card.dueDate.getHours() : DEFAULT_DUE_HOUR;
        const minutes = card.dueDate ? card.dueDate.getMinutes() : 0;
        dueDate = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes);
      }

      const isRowChanged = toRowId !== fromRowId;

      applyChange(card, {
        dueDate,
        addUserIds: isRowChanged && toRowId !== UNASSIGNED ? [toRowId] : [],
        removeUserIds: isRowChanged && fromRowId !== UNASSIGNED ? [fromRowId] : [],
      });
    },
    [dragging, data, applyChange],
  );

  const handleShiftRange = useCallback(
    (direction) => setRangeStart((prev) => addDays(prev, direction * 7)),
    [],
  );

  const handleToday = useCallback(
    () => setRangeStart(startOfWeek(new Date(), { weekStartsOn: 1 })),
    [],
  );

  const toggleCell = useCallback((key) => {
    setExpandedCells((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  if (isLoading) {
    return (
      <div className={styles.wrapper}>
        <Loader active size="big" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className={styles.wrapper}>
        <div className={styles.empty}>Data workload belum bisa dimuat.</div>
      </div>
    );
  }

  const gridTemplateColumns = `220px 180px 180px repeat(${dayCount}, minmax(${dayCount > 14 ? 96 : 128}px, 1fr))`;

  const renderChip = (card, rowId) => {
    const isEditable = canEditCard(card) && !card.isDone;
    const color = getProjectColor(card.projectId);
    const isOverdue =
      !card.isDone && card.dueDate && differenceInCalendarDays(card.dueDate, today) < 0;
    const otherMembers = card.memberIds.filter((memberId) => memberId !== rowId);

    return (
      <div
        key={card.id}
        draggable={isEditable}
        className={classNames(
          styles.chip,
          card.isDone && styles.chipDone,
          isOverdue && styles.chipOverdue,
          selectedCardId === card.id && styles.chipSelected,
          isEditable && styles.chipDraggable,
        )}
        style={{ borderLeftColor: color }}
        title={`${card.name}\n${card.projectName} › ${card.boardName} › ${card.listName}${
          card.dueDate ? `\nDue: ${formatDue(card.dueDate)}` : ''
        }`}
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = 'move';
          event.dataTransfer.setData('text/plain', card.id);
          setDragging({ cardId: card.id, fromRowId: rowId });
        }}
        onDragEnd={() => {
          setDragging(null);
          setDragOverKey(null);
        }}
        onClick={() => setSelectedCardId(card.id === selectedCardId ? null : card.id)}
      >
        <div className={styles.chipName}>{card.name}</div>
        <div className={styles.chipMeta}>
          <span className={styles.chipProject} style={{ color }}>
            {card.boardName}
          </span>
          <span className={styles.chipList}>{card.listName}</span>
          {otherMembers.length > 0 && (
            <span className={styles.chipShared} title="Dikerjakan bareng orang lain">
              +{otherMembers.length}
            </span>
          )}
        </div>
      </div>
    );
  };

  const renderCell = (row, columnKey, extraClassName) => {
    const cards = row.buckets[columnKey] || [];
    const cellKey = `${row.id}:${columnKey}`;
    const isExpanded = !!expandedCells[cellKey];
    const openCount = cards.filter((card) => !card.isDone).length;
    const visible = isExpanded ? cards : cards.slice(0, VISIBLE_CHIPS);
    const isDroppable = !!dragging && columnKey !== OVERDUE;

    let loadClassName = null;
    if (columnKey !== NO_DATE && columnKey !== OVERDUE) {
      if (openCount >= 5) {
        loadClassName = styles.load3;
      } else if (openCount >= 3) {
        loadClassName = styles.load2;
      } else if (openCount >= 1) {
        loadClassName = styles.load1;
      }
    }

    return (
      <div
        key={cellKey}
        className={classNames(
          styles.cell,
          extraClassName,
          loadClassName,
          row.id === UNASSIGNED && styles.cellUnassigned,
          isDroppable && dragOverKey === cellKey && styles.cellDragOver,
        )}
        onDragOver={(event) => {
          if (!isDroppable) {
            return;
          }
          event.preventDefault();
          if (dragOverKey !== cellKey) {
            setDragOverKey(cellKey);
          }
        }}
        onDrop={(event) => {
          event.preventDefault();
          handleDrop(row.id, columnKey);
        }}
      >
        {visible.map((card) => renderChip(card, row.id))}
        {cards.length > VISIBLE_CHIPS && (
          <button type="button" className={styles.more} onClick={() => toggleCell(cellKey)}>
            {isExpanded ? '−' : `+${cards.length - VISIBLE_CHIPS}`}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className={styles.wrapper}>
      <div className={styles.toolbar}>
        <div className={styles.segment}>
          <button
            type="button"
            title={data.isAdmin ? 'Per orang' : 'Kerjaan saya'}
            className={classNames(effectiveViewMode === 'list' && styles.active)}
            onClick={() => setViewMode('list')}
          >
            <Icon fitted name="list" />
          </button>
          <button
            type="button"
            title="Timeline"
            className={classNames(effectiveViewMode === 'timeline' && styles.active)}
            onClick={() => setViewMode('timeline')}
          >
            <Icon fitted name="calendar alternate outline" />
          </button>
        </div>

        {effectiveViewMode === 'list' && data.isAdmin && (
          <select
            className={styles.select}
            value={effectiveListUserId}
            onChange={(event) => setListUserId(event.target.value)}
          >
            {listUserOptions.map((option) => (
              <option key={option.key} value={option.value}>
                {option.text}
              </option>
            ))}
          </select>
        )}

        {effectiveViewMode === 'timeline' && (
          <>
            <div className={styles.segment}>
              <button type="button" onClick={() => handleShiftRange(-1)}>
                <Icon fitted name="chevron left" />
              </button>
              <button type="button" className={styles.segmentText} onClick={handleToday}>
                {format(rangeStart, 'd MMM', { locale: idLocale })} –{' '}
                {format(rangeEnd, 'd MMM', { locale: idLocale })}
              </button>
              <button type="button" onClick={() => handleShiftRange(1)}>
                <Icon fitted name="chevron right" />
              </button>
            </div>
            <select
              className={styles.select}
              value={dayCount}
              onChange={(event) => setDayCount(Number(event.target.value))}
            >
              {RANGE_OPTIONS.map((option) => (
                <option key={option.key} value={option.value}>
                  {option.text}
                </option>
              ))}
            </select>
            <select
              className={styles.select}
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value)}
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.key} value={option.value}>
                  {option.text}
                </option>
              ))}
            </select>
          </>
        )}

        <div className={styles.spacer} />

        <ProjectFilter
          options={projectOptions}
          excludedIds={excludedProjectIds}
          onChange={setExcludedProjectIds}
        />
        <div className={styles.searchBox}>
          <Icon fitted name="search" />
          <input
            placeholder="Cari"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <button
          type="button"
          title="Tampilkan done"
          className={classNames(styles.iconButton, showDone && styles.active)}
          onClick={() => setShowDone(!showDone)}
        >
          <Icon fitted name="check circle outline" />
        </button>
        {data.isAdmin && effectiveViewMode === 'timeline' && (
          <button
            type="button"
            title="Sembunyikan yang kosong"
            className={classNames(styles.iconButton, hideIdle && styles.active)}
            onClick={() => setHideIdle(!hideIdle)}
          >
            <Icon fitted name="user times" />
          </button>
        )}
        <button type="button" title="Muat ulang" className={styles.iconButton} onClick={fetchData}>
          <Icon fitted name="refresh" />
        </button>
      </div>

      {message && (
        <div
          className={classNames(
            styles.message,
            message.type === 'error' ? styles.messageError : styles.messageInfo,
          )}
        >
          {message.text}
          <Icon name="close" link onClick={() => setMessage(null)} />
        </div>
      )}

      <div className={styles.body}>
        {effectiveViewMode === 'list' ? (
          <div className={styles.listScroller}>
            {listGroups.length === 0 && <div className={styles.empty}>Kosong</div>}
            {listGroups.map((group) => (
              <div key={group.key} className={classNames(styles.group, group.className)}>
                <div className={styles.groupTitle}>
                  {group.title}
                  <span className={styles.groupCount}>{group.cards.length}</span>
                </div>
                {group.cards.map((card) => {
                  const color = getProjectColor(card.projectId);
                  const others = card.memberIds
                    .filter((memberId) => memberId !== effectiveListUserId)
                    .map((memberId) => usersById[memberId])
                    .filter(Boolean);
                  return (
                    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
                    <div
                      key={card.id}
                      className={classNames(
                        styles.listItem,
                        selectedCardId === card.id && styles.listItemSelected,
                      )}
                      style={{ borderLeftColor: color }}
                      onClick={() => setSelectedCardId(card.id === selectedCardId ? null : card.id)}
                    >
                      <div className={styles.listMain}>
                        <div className={styles.listName}>{card.name}</div>
                        <div className={styles.listMeta}>
                          <span style={{ color }} className={styles.chipProject}>
                            {card.projectName} › {card.boardName}
                          </span>
                          <span className={styles.listStatus}>{card.listName}</span>
                          {card.labels.map((label) => (
                            <span key={`${label.name}-${label.color}`} className={styles.label}>
                              {label.name || label.color}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className={styles.listSide}>
                        {others.length > 0 && (
                          <span
                            className={styles.listOthers}
                            title={others.map((user) => user.name).join(', ')}
                          >
                            {others.slice(0, 3).map((user) => (
                              <span key={user.id} className={styles.avatarSmall}>
                                {getInitials(user.name)}
                              </span>
                            ))}
                          </span>
                        )}
                        <span className={styles.listDue}>
                          {card.dueDate ? formatDue(card.dueDate) : '—'}
                        </span>
                        <a
                          href={Paths.CARDS.replace(':id', card.id)}
                          target="_blank"
                          rel="noreferrer"
                          title="Buka card"
                          onClick={(event) => event.stopPropagation()}
                        >
                          <Icon name="external alternate" />
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        ) : (
          <div className={styles.scroller}>
            <div className={styles.grid} style={{ gridTemplateColumns }}>
              <div className={classNames(styles.headCell, styles.stickyCol0)} />
              <div
                className={classNames(styles.headCell, styles.stickyCol1, styles.headOverdue)}
                title="Lewat due date"
              >
                <Icon fitted name="clock outline" />
              </div>
              <div
                className={classNames(styles.headCell, styles.stickyCol2)}
                title="Tanpa deadline"
              >
                <Icon fitted name="inbox" />
              </div>
              {days.map((day) => {
                const diff = differenceInCalendarDays(day, today);
                const isWeekend = day.getDay() === 0 || day.getDay() === 6;
                return (
                  <div
                    key={toDayKey(day)}
                    className={classNames(
                      styles.headCell,
                      isWeekend && styles.weekend,
                      diff === 0 && styles.today,
                      diff < 0 && styles.past,
                    )}
                  >
                    {format(day, 'EEE', { locale: idLocale })}
                    <span className={styles.headDate}>
                      {format(day, 'd MMM', { locale: idLocale })}
                    </span>
                  </div>
                );
              })}

              {rows.map((row) => (
                <React.Fragment key={row.id}>
                  <div
                    className={classNames(
                      styles.rowHead,
                      styles.stickyCol0,
                      row.id === UNASSIGNED && styles.cellUnassigned,
                    )}
                  >
                    <div className={styles.person}>
                      <span className={styles.avatar}>
                        {row.id === UNASSIGNED ? (
                          <Icon fitted name="inbox" />
                        ) : (
                          getInitials(row.name)
                        )}
                      </span>
                      <span className={styles.personName}>{row.name}</span>
                    </div>
                    <div className={styles.stats}>
                      <span title="Open">{row.stats.open}</span>
                      {row.stats.overdue > 0 && (
                        <span className={styles.statOverdue} title="Telat">
                          {row.stats.overdue}
                        </span>
                      )}
                    </div>
                  </div>
                  {renderCell(row, OVERDUE, classNames(styles.stickyCol1, styles.cellOverdue))}
                  {renderCell(row, NO_DATE, classNames(styles.stickyCol2, styles.cellNoDate))}
                  {days.map((day) => {
                    const isWeekend = day.getDay() === 0 || day.getDay() === 6;
                    const diff = differenceInCalendarDays(day, today);
                    return renderCell(
                      row,
                      toDayKey(day),
                      classNames(isWeekend && styles.weekend, diff === 0 && styles.today),
                    );
                  })}
                </React.Fragment>
              ))}
            </div>
          </div>
        )}

        {selectedCard && (
          <CardPanel
            key={selectedCard.id}
            card={selectedCard}
            data={data}
            usersById={usersById}
            headers={headers}
            canEdit={canEditCard(selectedCard)}
            onClose={() => setSelectedCardId(null)}
            onApplyChange={applyChange}
            onPatchLocal={patchLocalCard}
            onError={showMessage}
            onReload={fetchData}
          />
        )}
      </div>
    </div>
  );
});

export default Workload;
