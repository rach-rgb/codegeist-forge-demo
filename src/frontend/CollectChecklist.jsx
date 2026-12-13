import React, { useState } from 'react';
import { Checkbox, SectionMessage, Stack, Text } from '@forge/react';
import { GUIDE_TITLES, GUIDE_KIND } from '../core/constant/gateGuide';

/** "Collect more logs": 모아야 할 것을 체크리스트로 보여 줍니다. 체크 표시는 이 화면에서만 쓰입니다. */
export const CollectChecklist = ({ items }) => {
  const [done, setDone] = useState([]);
  const toggle = (item, checked) =>
    setDone((list) => (checked ? [...list, item] : list.filter((x) => x !== item)));
  return (
    <SectionMessage appearance="warning" title={GUIDE_TITLES[GUIDE_KIND.NEED_INFO]}>
      <Stack space="space.050">
        <Text>Nothing is written to Jira yet. Gather these, then analyze again.</Text>
        {items.map((item) => (
          <Checkbox
            key={item}
            label={item}
            isChecked={done.includes(item)}
            onChange={(e) => toggle(item, Boolean(e.target.checked))}
          />
        ))}
      </Stack>
    </SectionMessage>
  );
};
