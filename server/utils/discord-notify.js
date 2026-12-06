/**
 * Bigtech: post card changes to a Discord channel.
 *
 * Enabled when DISCORD_WEBHOOK_URL is set. Hooked into sendWebhooks, so it sees every card
 * event in one place. It never throws and never blocks the request that caused the event.
 *
 * DISCORD_EVENTS (optional, comma separated) limits which events are sent, e.g.
 *   cardCreate,cardUpdate,cardMembershipCreate
 */

const { ProxyAgent } = require('undici');

const COLORS = {
  green: 0x2ecc71,
  blue: 0x3498db,
  orange: 0xe67e22,
  red: 0xe74c3c,
  grey: 0x95a5a6,
};

const DEFAULT_EVENTS = [
  'cardCreate',
  'cardUpdate',
  'cardDelete',
  'cardMembershipCreate',
  'cardMembershipDelete',
  'commentCreate',
];

const clip = (text, max) => {
  const value = `${text || ''}`.replace(/\s+/g, ' ').trim();
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
};

const formatDate = (value) => {
  if (!value) {
    return 'tanpa deadline';
  }
  return new Date(value).toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const getListName = async (listId) => {
  try {
    const result = await sails.sendNativeQuery('SELECT name FROM list WHERE id = $1', [listId]);
    return (result.rows[0] && result.rows[0].name) || '?';
  } catch {
    return '?';
  }
};

const getCardMemberNames = async (cardId) => {
  try {
    const result = await sails.sendNativeQuery(
      `SELECT u.name FROM card_membership cm JOIN user_account u ON u.id = cm.user_id
       WHERE cm.card_id = $1 ORDER BY cm.id`,
      [cardId],
    );
    return result.rows.map((row) => row.name);
  } catch {
    return [];
  }
};

const buildEmbed = async (event, data, prevData, user) => {
  const { item, included = {} } = data;
  const card = (included.cards && included.cards[0]) || item;
  const project = included.projects && included.projects[0];
  const board = included.boards && included.boards[0];
  const where = [project && project.name, board && board.name].filter(Boolean).join(' › ');
  const actor = user && user.name ? user.name : 'Seseorang';
  const url = `${sails.config.custom.baseUrl}/cards/${card.id}`;

  const embed = {
    title: clip(card.name, 200),
    url,
    footer: { text: where },
    timestamp: new Date().toISOString(),
  };

  switch (event) {
    case 'cardCreate': {
      const listName = await getListName(card.listId);
      return {
        ...embed,
        color: COLORS.green,
        author: { name: `${actor} bikin card baru` },
        description: `List: **${listName}**`,
      };
    }
    case 'cardDelete':
      return {
        ...embed,
        url: undefined,
        color: COLORS.red,
        author: { name: `${actor} hapus card` },
      };
    case 'cardUpdate': {
      const prev = prevData && prevData.item;
      if (!prev) {
        return null;
      }
      const lines = [];
      if (prev.listId !== item.listId) {
        const [from, to] = await Promise.all([getListName(prev.listId), getListName(item.listId)]);
        lines.push(`Status: **${from}** → **${to}**`);
      }
      const prevDue = prev.dueDate ? new Date(prev.dueDate).getTime() : null;
      const nextDue = item.dueDate ? new Date(item.dueDate).getTime() : null;
      if (prevDue !== nextDue) {
        lines.push(`Due date: ${formatDate(prev.dueDate)} → **${formatDate(item.dueDate)}**`);
      }
      if (!!prev.isDueCompleted !== !!item.isDueCompleted) {
        lines.push(item.isDueCompleted ? 'Ditandai **selesai**' : 'Tanda selesai dicabut');
      }
      if (prev.name !== item.name) {
        lines.push(`Nama: ${clip(prev.name, 100)} → **${clip(item.name, 100)}**`);
      }
      if ((prev.description || '') !== (item.description || '')) {
        lines.push('Deskripsi diubah');
      }
      if (lines.length === 0) {
        return null;
      }
      return {
        ...embed,
        color: COLORS.blue,
        author: { name: `${actor} update card` },
        description: lines.join('\n'),
      };
    }
    case 'cardMembershipCreate':
    case 'cardMembershipDelete': {
      const target = included.users && included.users[0];
      const isAdd = event === 'cardMembershipCreate';
      const members = await getCardMemberNames(card.id);
      return {
        ...embed,
        color: isAdd ? COLORS.orange : COLORS.grey,
        author: {
          name: `${actor} ${isAdd ? 'assign' : 'lepas'} ${target ? target.name : 'seseorang'}`,
        },
        description: `PIC sekarang: ${members.length > 0 ? members.join(', ') : '_belum ada_'}`,
      };
    }
    case 'commentCreate':
      return {
        ...embed,
        color: COLORS.grey,
        author: { name: `${actor} komentar` },
        description: clip(item.text, 500),
      };
    default:
      return null;
  }
};

const notifyDiscord = (event, buildData, buildPrevData, user) => {
  const url = process.env.DISCORD_WEBHOOK_URL;
  if (!url) {
    return;
  }

  const allowed = process.env.DISCORD_EVENTS
    ? process.env.DISCORD_EVENTS.split(',').map((value) => value.trim())
    : DEFAULT_EVENTS;
  if (!allowed.includes(event)) {
    return;
  }

  (async () => {
    try {
      const embed = await buildEmbed(event, buildData(), buildPrevData && buildPrevData(), user);
      if (!embed) {
        return;
      }

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'Bigtech Task', embeds: [embed] }),
        dispatcher: sails.config.custom.outgoingProxy
          ? new ProxyAgent(sails.config.custom.outgoingProxy)
          : undefined,
      });

      if (!response.ok) {
        sails.log.error(`Discord notify failed: ${response.status} ${await response.text()}`);
      }
    } catch (error) {
      sails.log.error(`Discord notify failed: ${error}`);
    }
  })();
};

module.exports = notifyDiscord;
