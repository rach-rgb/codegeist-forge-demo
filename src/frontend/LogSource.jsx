import React, { useState } from 'react';
import {
  Button,
  Inline,
  Label,
  Link,
  List,
  ListItem,
  Lozenge,
  SectionMessage,
  Select,
  Stack,
  Text,
  TextArea,
} from '@forge/react';
import { isPcReport, parseLog } from '../core/analysis/parser';
import { STORED_LOG_CHARS } from '../core/constant/storage';
import { PC_LOG } from './constant/logSource';

/**
 * 로그 입력: "내 PC 확인"(Windows 전용) 강조 버튼, 내장 샘플 목록, 로그 입력 칸.
 * 샘플을 고르면 설명 한 줄만 보여 주고 로그는 접어 둡니다.
 */

/** Windows 수집 프로그램 (tools/hdmi-collector). GitHub Releases 의 최신 버전을 받습니다. */
const COLLECTOR_DOWNLOAD_URL =
  'https://github.com/rach-rgb/codegeist-forge-demo/releases/latest/download/hdmi-collector.exe';

const PcLogSteps = () => (
  <SectionMessage appearance="information" title="How to check your PC">
    <List type="ordered">
      <ListItem>
        <Link href={COLLECTOR_DOWNLOAD_URL} openNewTab>
          Download the PC report tool
        </Link>{' '}
        and run it on the PC connected to the display. If Windows warns about an unknown app, select
        More info, then Run anyway.
      </ListItem>
      <ListItem>
        It copies a report of your PC and display details and recent display events. Nothing is
        installed or changed.
      </ListItem>
      <ListItem>
        Paste the report below and select Analyze. It is saved in any ticket you create.
      </ListItem>
    </List>
  </SectionMessage>
);

export const LogSource = ({ samples, choice, text, onPickSample, onPickPcLog, onTextChange }) => {
  // 사용자가 로그를 펼친 샘플 id
  const [openSample, setOpenSample] = useState(null);
  const options = samples.map((s) => ({ label: s.title, value: s.id }));
  const isSample = samples.some((s) => s.id === choice);
  const showLog = !isSample || openSample === choice;
  const scenario = isSample ? parseLog(text).header.symptom : null;

  return (
    <Stack space="space.150">
      <Stack space="space.075">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Button appearance="discovery" onClick={onPickPcLog}>
            Check my PC
          </Button>
          <Lozenge appearance="new" isBold>
            Windows only
          </Lozenge>
        </Inline>
        {choice === PC_LOG && <PcLogSteps />}
      </Stack>
      <Stack space="space.050">
        <Label labelFor="log-sample">Or try a sample (simulated)</Label>
        <Select
          inputId="log-sample"
          placeholder="Choose a sample"
          options={options}
          value={options.find((o) => o.value === choice) ?? null}
          onChange={(option) => {
            if (!option) return;
            setOpenSample(null);
            onPickSample(samples.find((s) => s.id === option.value));
          }}
        />
      </Stack>
      {scenario && <Text>Scenario: {scenario}</Text>}
      {isSample && (
        <Inline>
          <Button appearance="subtle" onClick={() => setOpenSample(showLog ? null : choice)}>
            {showLog ? 'Hide log' : 'Show log'}
          </Button>
        </Inline>
      )}
      {showLog && (
        <Stack space="space.050">
          <Label labelFor="log-text">Log</Label>
          <TextArea
            id="log-text"
            value={text}
            isMonospaced
            minimumRows={12}
            placeholder={
              choice === PC_LOG
                ? 'Paste the PC report here'
                : 'Paste an HDMI log, or choose a sample above'
            }
            onChange={(e) => onTextChange(e.target.value)}
          />
        </Stack>
      )}
      {choice === PC_LOG && text.trim() && !isPcReport(text) && (
        <SectionMessage appearance="warning" title="This doesn't look like a PC report">
          <Text>Run the PC report tool again and paste exactly what it copies.</Text>
        </SectionMessage>
      )}
      {text.length > STORED_LOG_CHARS && (
        <SectionMessage appearance="warning" title="This log is very long">
          <Text>
            The issue panel keeps only the first {STORED_LOG_CHARS.toLocaleString()} characters.
            Trim lines far from the problem if the end of the log matters.
          </Text>
        </SectionMessage>
      )}
    </Stack>
  );
};
