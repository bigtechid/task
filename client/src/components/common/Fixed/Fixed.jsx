/*!
 * Copyright (c) 2026 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import React from 'react';
import { useSelector } from 'react-redux';

import selectors from '../../../selectors';
import Paths from '../../../constants/Paths';
import Header from '../Header';
import Favorites from '../Favorites';
import HomeActions from '../HomeActions';
import Project from '../../projects/Project';
import BoardActions from '../../boards/BoardActions';

import styles from './Fixed.module.scss';

const Fixed = React.memo(() => {
  const { projectId } = useSelector(selectors.selectPath);
  const board = useSelector(selectors.selectCurrentBoard);
  const isWorkload = useSelector((state) => {
    const pathsMatch = selectors.selectPathsMatch(state);
    return !!pathsMatch && pathsMatch.pattern.path === Paths.WORKLOAD;
  });

  return (
    <div className={styles.wrapper}>
      <Header />
      {!isWorkload && <Favorites />}
      {projectId === undefined && !isWorkload && <HomeActions />}
      {projectId && <Project />}
      {board && !board.isFetching && <BoardActions />}
    </div>
  );
});

export default Fixed;
