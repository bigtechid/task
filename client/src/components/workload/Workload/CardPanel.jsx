/**
 * Bigtech: card editor shown on the right side of the Workload page.
 * Everything goes through the normal card / comment endpoints, so board permissions,
 * realtime updates and notifications behave exactly as when editing on the board.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import classNames from 'classnames';
import { Button, Checkbox, Dropdown, Icon, Input, Loader, TextArea } from 'semantic-ui-react';

import socket from '../../../api/socket';
import Paths from '../../../constants/Paths';
import {
  DEFAULT_DUE_HOUR,
  DONE_LIST_NAME_REGEX,
  fromDayKey,
  getInitials,
  getProjectColor,
  toDayKey,
} from './helpers';

import styles from './Workload.module.scss';

const POSITION_STEP = 65536;

const toTimeValue = (date) =>
  date
    ? `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
    : '';

const CardPanel = React.memo(
  ({
    card,
    data,
    usersById,
    headers,
    canEdit,
    onClose,
    onApplyChange,
    onPatchLocal,
    onError,
    onReload,
  }) => {
    const [name, setName] = useState(card.name);
    const [description, setDescription] = useState('');
    const [savedDescription, setSavedDescription] = useState('');
    const [isDescriptionLoading, setIsDescriptionLoading] = useState(true);
    const [comment, setComment] = useState('');
    const [isSending, setIsSending] = useState(false);

    useEffect(() => {
      setName(card.name);
    }, [card.name]);

    useEffect(() => {
      let isActive = true;
      setIsDescriptionLoading(true);

      socket
        .get(`/cards/${card.id}`, undefined, headers)
        .then((body) => {
          if (!isActive) {
            return;
          }
          const value = (body.item && body.item.description) || '';
          setDescription(value);
          setSavedDescription(value);
        })
        .catch(() => onError('Gagal memuat deskripsi card.'))
        .finally(() => {
          if (isActive) {
            setIsDescriptionLoading(false);
          }
        });

      return () => {
        isActive = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [card.id]);

    const patchCard = useCallback(
      async (values, localPatch) => {
        onPatchLocal(card.id, localPatch || {});
        try {
          await socket.patch(`/cards/${card.id}`, values, headers);
        } catch (error) {
          onError(
            `Gagal menyimpan "${card.name}"${error && error.message ? `: ${error.message}` : ''}`,
          );
          onReload();
        }
      },
      [card.id, card.name, headers, onPatchLocal, onError, onReload],
    );

    const handleNameBlur = useCallback(() => {
      const next = name.trim();
      if (!next) {
        setName(card.name);
        return;
      }
      if (next !== card.name) {
        patchCard({ name: next }, { name: next });
      }
    }, [name, card.name, patchCard]);

    const handleDescriptionBlur = useCallback(() => {
      if (description !== savedDescription) {
        setSavedDescription(description);
        patchCard({ description: description.trim() ? description : null });
      }
    }, [description, savedDescription, patchCard]);

    const lists = data.listsByBoard[card.boardId] || [];

    const listOptions = useMemo(
      () => lists.map((list) => ({ key: list.id, value: list.id, text: list.name })),
      [lists],
    );

    const handleListChange = useCallback(
      (listId) => {
        if (listId === card.listId) {
          return;
        }
        const list = lists.find((item) => item.id === listId);
        if (!list) {
          return;
        }
        const lastPosition = data.cards
          .filter((item) => item.listId === listId)
          .reduce((max, item) => Math.max(max, item.position || 0), 0);

        patchCard(
          { listId, position: lastPosition + POSITION_STEP },
          {
            listId,
            listName: list.name,
            position: lastPosition + POSITION_STEP,
            isDone: list.type === 'closed' || DONE_LIST_NAME_REGEX.test(list.name),
          },
        );
      },
      [card.listId, lists, data.cards, patchCard],
    );

    const handleDueChange = useCallback(
      (dayValue, timeValue) => {
        if (!dayValue) {
          return;
        }
        const day = fromDayKey(dayValue);
        const [hours, minutes] = (timeValue || `${DEFAULT_DUE_HOUR}:00`).split(':').map(Number);
        onApplyChange(card, {
          dueDate: new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes),
        });
      },
      [card, onApplyChange],
    );

    const handleCompletedChange = useCallback(
      (checked) => {
        patchCard({ isDueCompleted: checked }, { isDueCompleted: checked, isDone: checked });
      },
      [patchCard],
    );

    const handleSendComment = useCallback(async () => {
      const text = comment.trim();
      if (!text) {
        return;
      }
      setIsSending(true);
      try {
        await socket.post(`/cards/${card.id}/comments`, { text }, headers);
        setComment('');
        onError('Komentar terkirim.', 'info');
      } catch (error) {
        onError(`Gagal kirim komentar${error && error.message ? `: ${error.message}` : ''}`);
      } finally {
        setIsSending(false);
      }
    }, [comment, card.id, headers, onError]);

    const boardMemberIds = data.boardMembers[card.boardId] || [];
    const color = getProjectColor(card.projectId);

    return (
      <div className={styles.panel}>
        <div className={styles.panelHeader}>
          <span className={styles.panelProject} style={{ color }}>
            {card.projectName} › {card.boardName}
          </span>
          <Icon name="close" link onClick={onClose} />
        </div>

        {canEdit ? (
          <Input
            fluid
            className={styles.panelNameInput}
            value={name}
            onChange={(_, { value }) => setName(value)}
            onBlur={handleNameBlur}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.target.blur();
              }
            }}
          />
        ) : (
          <div className={styles.panelTitle}>{card.name}</div>
        )}

        {!canEdit && <div className={styles.panelHint}>Hanya lihat</div>}

        <div className={styles.panelSection}>
          <span className={styles.panelLabel}>Status</span>
          {canEdit ? (
            <Dropdown
              fluid
              selection
              options={listOptions}
              value={card.listId}
              onChange={(_, { value }) => handleListChange(value)}
            />
          ) : (
            <div>{card.listName}</div>
          )}
        </div>

        {card.labels.length > 0 && (
          <div className={styles.panelRow}>
            <span className={styles.panelLabel}>Label</span>
            {card.labels.map((label) => (
              <span key={`${label.name}-${label.color}`} className={styles.label}>
                {label.name || label.color}
              </span>
            ))}
          </div>
        )}

        <div className={styles.panelSection}>
          <span className={styles.panelLabel}>Due date</span>
          {canEdit ? (
            <>
              <div className={styles.dueEditor}>
                <input
                  type="date"
                  value={card.dueDate ? toDayKey(card.dueDate) : ''}
                  onChange={(event) =>
                    handleDueChange(event.target.value, toTimeValue(card.dueDate))
                  }
                />
                <input
                  type="time"
                  value={toTimeValue(card.dueDate)}
                  disabled={!card.dueDate}
                  onChange={(event) => handleDueChange(toDayKey(card.dueDate), event.target.value)}
                />
                {card.dueDate && (
                  <button type="button" onClick={() => onApplyChange(card, { dueDate: null })}>
                    <Icon fitted name="close" />
                  </button>
                )}
              </div>
              {card.dueDate && (
                <Checkbox
                  className={styles.panelCheckbox}
                  label="Selesai"
                  checked={card.isDueCompleted}
                  onChange={(_, { checked }) => handleCompletedChange(checked)}
                />
              )}
            </>
          ) : (
            <div>{card.dueDate ? card.dueDate.toLocaleString('id-ID') : '—'}</div>
          )}
        </div>

        <div className={styles.panelSection}>
          <span className={styles.panelLabel}>PIC</span>
          <div className={styles.memberList}>
            {boardMemberIds
              .map((userId) => usersById[userId])
              .filter(Boolean)
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((user) => {
                const isMember = card.memberIds.includes(user.id);
                return (
                  <button
                    key={user.id}
                    type="button"
                    disabled={!canEdit}
                    className={classNames(styles.member, isMember && styles.memberActive)}
                    onClick={() =>
                      onApplyChange(
                        card,
                        isMember ? { removeUserIds: [user.id] } : { addUserIds: [user.id] },
                      )
                    }
                  >
                    <span className={styles.avatarSmall}>{getInitials(user.name)}</span>
                    {user.name}
                    {isMember && <Icon name="check" />}
                  </button>
                );
              })}
          </div>
        </div>

        <div className={styles.panelSection}>
          <span className={styles.panelLabel}>Deskripsi</span>
          {isDescriptionLoading ? (
            <Loader active inline size="small" />
          ) : (
            <TextArea
              className={styles.panelTextarea}
              rows={6}
              disabled={!canEdit}
              placeholder={canEdit ? 'Deskripsi' : '—'}
              value={description}
              onChange={(_, { value }) => setDescription(value)}
              onBlur={handleDescriptionBlur}
            />
          )}
        </div>

        {canEdit && (
          <div className={styles.panelSection}>
            <span className={styles.panelLabel}>Komentar</span>
            <TextArea
              className={styles.panelTextarea}
              rows={3}
              placeholder="Komentar"
              value={comment}
              onChange={(_, { value }) => setComment(value)}
            />
            <Button
              primary
              size="small"
              className={styles.panelSend}
              loading={isSending}
              disabled={!comment.trim() || isSending}
              onClick={handleSendComment}
            >
              Kirim
            </Button>
          </div>
        )}

        <a
          className={styles.openCard}
          href={Paths.CARDS.replace(':id', card.id)}
          target="_blank"
          rel="noreferrer"
        >
          <Icon name="external alternate" />
          Buka card
        </a>
      </div>
    );
  },
);

export default CardPanel;
