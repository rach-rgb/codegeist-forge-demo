import React, { useMemo } from 'react';
import {
  Box,
  Inline,
  Label,
  LoadingButton,
  Lozenge,
  SectionMessage,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  TextArea,
  Textfield,
  xcss,
} from '@forge/react';
import { edidOnlyHex } from '../core/analysis/edid';
import { parseLog } from '../core/analysis/parser';
import { isPcWindowsCapture } from '../core/analysis/stages';
import { SYMPTOM_MAX_CHARS } from '../core/constant/hardware';
import { STORED_LOG_CHARS } from '../core/constant/storage';
import { LOG_TABS } from './constant/logSource';
import { ErrorMessage } from './ErrorMessage';
import { PcLogSteps, SamplePicker } from './LogSource';

/** 탭 내용이 글 길이만큼 좁아지지 않게 합니다. */
const fullWidth = xcss({ width: '100%' });

/**
 * 프로젝트 페이지 "1. Log input": Check my PC / Try sample 탭, 로그 입력 칸, 입력 경고, Analyze 버튼.
 * 두 탭 모두 탭 안의 Symptom 칸 바로 아래에 Log 칸이 옵니다.
 * 탭, 샘플 선택값, 글은 부모가 갖습니다. setup 은 Analyze 버튼 위에 놓을 내용(케이블 등 설정 선택)입니다.
 */
export const LogInput = ({
  samples,
  tab,
  sampleId,
  text,
  symptom,
  analyzing,
  analyzed,
  error,
  onPickTab,
  onPickSample,
  onTextChange,
  onSymptomChange,
  onAnalyze,
  setup = null,
}) => {
  const header = useMemo(() => parseLog(text).header, [text]);
  const isPc = tab === LOG_TABS.PC;
  const edidOnly = Boolean(edidOnlyHex(text));
  const notPcReport = isPc && text.trim() && !isPcWindowsCapture(header.capture) && !edidOnly;

  return (
    <Stack space="space.100">
      <Tabs id="log-input-tabs" selected={tab} onChange={onPickTab} shouldUnmountTabPanelOnChange>
        <TabList>
          <Tab>
            <Inline space="space.075" alignBlock="center">
              <Text>Check my PC</Text>
              <Lozenge appearance="new" isBold>
                Windows only
              </Lozenge>
            </Inline>
          </Tab>
          <Tab>
            <Inline space="space.075" alignBlock="center">
              <Text>Try sample</Text>
              <Lozenge appearance="default">Preset</Lozenge>
            </Inline>
          </Tab>
        </TabList>
        <TabPanel>
          <Box paddingBlockStart="space.150" xcss={fullWidth}>
            <Stack space="space.150">
              <PcLogSteps />
              <Stack space="space.050">
                <Label labelFor="log-symptom">Symptom</Label>
                <Textfield
                  id="log-symptom"
                  value={symptom}
                  maxLength={SYMPTOM_MAX_CHARS}
                  placeholder="For example: screen flickers after waking from sleep"
                  onChange={(e) => onSymptomChange(e.target.value)}
                />
              </Stack>
            </Stack>
          </Box>
        </TabPanel>
        <TabPanel>
          <Box paddingBlockStart="space.150" xcss={fullWidth}>
            <SamplePicker samples={samples} choice={sampleId} onPickSample={onPickSample} />
          </Box>
        </TabPanel>
      </Tabs>
      <Stack space="space.050">
        <Label labelFor="log-text">Log</Label>
        <TextArea
          id="log-text"
          value={text}
          isMonospaced
          minimumRows={12}
          placeholder={isPc ? 'Paste the PC report here' : 'Choose a symptom or paste an HDMI log'}
          onChange={(e) => onTextChange(e.target.value)}
        />
      </Stack>
      {setup}
      {edidOnly && (
        <SectionMessage appearance="information" title="Display details only">
          <Text>There are no events here, so Symptom and connection details are not used.</Text>
        </SectionMessage>
      )}
      {notPcReport && (
        <SectionMessage appearance="warning" title="This doesn't look like a PC report">
          <Text>Run the script again and paste exactly what it copies.</Text>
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
      <Inline>
        <LoadingButton
          appearance={analyzed ? 'default' : 'primary'}
          isLoading={analyzing}
          isDisabled={!text.trim()}
          onClick={onAnalyze}
        >
          Analyze
        </LoadingButton>
      </Inline>
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </Stack>
  );
};
