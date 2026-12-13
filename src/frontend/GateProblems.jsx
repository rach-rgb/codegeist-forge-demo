import React from 'react';
import { List, ListItem, SectionMessage } from '@forge/react';

/** 판정 게이트의 검색이 실패했을 때, 빈 결과로 보이지 않도록 두 탭에 같은 안내를 보여 줍니다. */
export const GateProblems = ({ problems }) =>
  problems.length > 0 ? (
    <SectionMessage appearance="warning" title="Some checks did not finish">
      <List type="unordered">
        {problems.map((problem) => (
          <ListItem key={problem}>{problem}</ListItem>
        ))}
      </List>
    </SectionMessage>
  ) : null;
