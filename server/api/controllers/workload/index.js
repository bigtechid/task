/**
 * Bigtech: workload overview across all projects.
 *
 * GET /api/workload
 *
 * Admins get every active (non-deactivated) user and every card on every board.
 * Other users get only themselves and the cards they are a member of.
 * Changes (due date, assignees) go through the regular card / card-membership endpoints,
 * so board permissions and realtime updates still apply.
 */

const DONE_LIST_NAME_REGEX = /^(done|selesai|complete|completed|finish|finished)\b/i;

module.exports = {
  async fn() {
    const { currentUser } = this.req;
    const isAdmin = currentUser.role === User.Roles.ADMIN;

    const usersResult = await sails.sendNativeQuery(
      `SELECT id, name, username, email, role
       FROM user_account
       WHERE is_deactivated = false ${isAdmin ? '' : 'AND id = $1'}
       ORDER BY name`,
      isAdmin ? [] : [currentUser.id],
    );

    const cardsResult = await sails.sendNativeQuery(
      `SELECT c.id, c.name, c.position, c.due_date, c.is_due_completed, c.created_at, c.list_changed_at,
              c.board_id, l.id AS list_id, l.name AS list_name, l.type AS list_type,
              b.name AS board_name, p.id AS project_id, p.name AS project_name,
              COALESCE(
                (SELECT array_agg(cm.user_id::text ORDER BY cm.id)
                 FROM card_membership cm WHERE cm.card_id = c.id),
                '{}'
              ) AS member_ids,
              COALESCE(
                (SELECT json_agg(json_build_object('name', lb.name, 'color', lb.color) ORDER BY lb.position)
                 FROM card_label cl JOIN label lb ON lb.id = cl.label_id WHERE cl.card_id = c.id),
                '[]'
              ) AS labels
       FROM card c
       JOIN list l ON l.id = c.list_id
       JOIN board b ON b.id = c.board_id
       JOIN project p ON p.id = b.project_id
       WHERE l.type IN ('active', 'closed')
       ${
         isAdmin
           ? ''
           : 'AND EXISTS (SELECT 1 FROM card_membership x WHERE x.card_id = c.id AND x.user_id = $1)'
       }`,
      isAdmin ? [] : [currentUser.id],
    );

    const listsResult = await sails.sendNativeQuery(
      `SELECT l.id, l.board_id, l.name, l.type, l.position
       FROM list l JOIN board b ON b.id = l.board_id
       WHERE l.type IN ('active', 'closed') AND l.name IS NOT NULL
       ORDER BY l.position`,
    );

    const listsByBoard = {};
    listsResult.rows.forEach((row) => {
      (listsByBoard[row.board_id] = listsByBoard[row.board_id] || []).push({
        id: row.id,
        name: row.name,
        type: row.type,
      });
    });

    const boardMembersResult = await sails.sendNativeQuery(
      `SELECT board_id, array_agg(user_id::text) AS user_ids, array_agg(role) AS roles
       FROM board_membership GROUP BY board_id`,
    );

    const boardMembers = {};
    boardMembersResult.rows.forEach((row) => {
      boardMembers[row.board_id] = row.user_ids;
    });

    const editableBoardIds = boardMembersResult.rows
      .filter((row) =>
        row.user_ids.some(
          (userId, index) => userId === currentUser.id && row.roles[index] === 'editor',
        ),
      )
      .map((row) => row.board_id);

    if (!isAdmin) {
      Object.keys(boardMembers).forEach((boardId) => {
        if (!boardMembers[boardId].includes(currentUser.id)) {
          delete boardMembers[boardId];
          delete listsByBoard[boardId];
        }
      });
    }

    return {
      currentUserId: currentUser.id,
      isAdmin,
      users: usersResult.rows.map((row) => ({
        id: row.id,
        name: row.name,
        username: row.username,
        email: row.email,
        role: row.role,
      })),
      cards: cardsResult.rows.map((row) => ({
        id: row.id,
        name: row.name,
        position: row.position,
        dueDate: row.due_date,
        isDueCompleted: !!row.is_due_completed,
        isDone:
          row.list_type === 'closed' ||
          !!row.is_due_completed ||
          DONE_LIST_NAME_REGEX.test(row.list_name || ''),
        createdAt: row.created_at,
        listChangedAt: row.list_changed_at,
        listId: row.list_id,
        listName: row.list_name,
        boardId: row.board_id,
        boardName: row.board_name,
        projectId: row.project_id,
        projectName: row.project_name,
        memberIds: row.member_ids,
        labels: row.labels,
      })),
      boardMembers,
      editableBoardIds,
      listsByBoard,
    };
  },
};
