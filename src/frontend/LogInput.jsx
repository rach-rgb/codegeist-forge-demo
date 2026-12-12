import React, { useMemo, useState } from 'react';
import {
  Button,
  Inline,
  Label,
  LoadingButton,
  SectionMessage,
  Stack,
  Text,
  TextArea,
} from '@forge/react';
import { edidOnlyHex } from '../core/analysis/edid';
import { parseLog } from '../core/analysis/parser';
import { isPcWindowsCapture } from '../core/analysis/stages';
import { STORED_LOG_CHARS } from '../core/constant/storage';
import { PC_LOG } from './constant/logSource';
import { ErrorMessage } from './ErrorMessage';
import { LogSource } from './LogSource';

/**
 * 프로젝트 페이지 "1. Log input": 내 PC 확인 버튼, 샘플 목록, 로그 입력 칸, 입력 경고, Analyze 버튼.
 * 샘플을 고르면 증상 한 줄만 보여 주고 로그는 접어 둡니다. 선택값과 글은 부모가 갖습니다.
 */
export const LogInput = ({
  samples,
  choice,
  text,
  analyzing,
  analyzed,
  error,
  onPickSample,
  onPickPcLog,
  onTextChange,
  onAnalyze,
}) => {
  // 샘플 로그는 접어 두고, 사용자가 펼친 샘플 id 를 기억합니다.
  const [openSample, setOpenSample] = useState(null);
  const header = useMemo(() => parseLog(text).header, [text]);
  const isSample = samples.some((s) => s.id === choice);
  const showLog = !isSample || openSample === choice;
  const notPcReport =
    choice === PC_LOG && text.trim() && !isPcWindowsCapture(header.capture) && !edidOnlyHex(text);

  return (
    <Stack space="space.100">
      <LogSource
        samples={samples}
        choice={choice}
        onPickSample={(sample) => {
          setOpenSample(null);
          onPickSample(sample);
        }}
        onPickPcLog={onPickPcLog}
      />
      {isSample && header.symptom && <Text>Reported: {header.symptom}</Text>}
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
      {notPcReport && (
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
