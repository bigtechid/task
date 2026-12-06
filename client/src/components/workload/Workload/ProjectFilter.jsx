/**
 * Bigtech: project filter for the Workload page. Every project is selected by default;
 * untick the ones you do not want to see.
 */

import React, { useEffect, useRef, useState } from 'react';
import classNames from 'classnames';
import { Checkbox, Icon } from 'semantic-ui-react';

import { getProjectColor } from './helpers';

import styles from './Workload.module.scss';

const ProjectFilter = React.memo(({ options, excludedIds, onChange }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const ref = useRef(null);

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }
    const handleClick = (event) => {
      if (ref.current && !ref.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [isOpen]);

  const selectedCount = options.filter((option) => !excludedIds.includes(option.id)).length;
  const visible = options.filter((option) =>
    option.name.toLowerCase().includes(query.toLowerCase()),
  );

  const toggle = (id) => {
    onChange(excludedIds.includes(id) ? excludedIds.filter((x) => x !== id) : [...excludedIds, id]);
  };

  let label = `${selectedCount}/${options.length}`;
  if (selectedCount === options.length) {
    label = 'Project';
  } else if (selectedCount === 0) {
    label = '0 project';
  }

  return (
    <div className={styles.filter} ref={ref}>
      <button
        type="button"
        className={classNames(styles.toolButton, selectedCount !== options.length && styles.active)}
        onClick={() => setIsOpen(!isOpen)}
      >
        {label}
        <Icon fitted name={isOpen ? 'chevron up' : 'chevron down'} style={{ marginLeft: 8 }} />
      </button>
      {isOpen && (
        <div className={styles.filterMenu}>
          <input
            className={styles.filterSearch}
            placeholder="Cari"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <div className={styles.filterActions}>
            <button type="button" onClick={() => onChange([])}>
              Pilih semua
            </button>
            <button type="button" onClick={() => onChange(options.map((option) => option.id))}>
              Kosongkan
            </button>
          </div>
          <div className={styles.filterList}>
            {visible.map((option) => (
              <div key={option.id} className={styles.filterItem}>
                <Checkbox
                  checked={!excludedIds.includes(option.id)}
                  onChange={() => toggle(option.id)}
                  label={
                    <label>
                      <span
                        className={styles.filterDot}
                        style={{ background: getProjectColor(option.id) }}
                      />
                      {option.name}
                    </label>
                  }
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});

export default ProjectFilter;
