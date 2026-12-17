import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { get } from '../api/client';
import { Button } from '../ui/Button';
import { Combobox } from '../ui/Combobox';
import { Modal } from '../ui/Modal';
import { clean, type MissionServiceInfo } from './types';
import styles from './Apply.module.css';

type Country = { id: string; name: string; missionCount: number };
type MissionRow = { id: string; name: string; city: string };
type MissionDetail = { id: string; name: string; services: { missionServiceId: string; code: string; name: string }[] };

/**
 * Step 1 – Mission & service (PRD §7.8): Country → Mission → Service, only active ones [BR-A4-01],
 * then the service information panel. Warns about an open application for the same service [BR-A4-06].
 */
export function StepService({ initialMissionServiceId, onContinue }: { initialMissionServiceId?: string | null; onContinue: (info: MissionServiceInfo) => void }) {
  const [countryId, setCountryId] = useState<string | null>(null);
  const [missionId, setMissionId] = useState<string | null>(null);
  const [msId, setMsId] = useState<string | null>(initialMissionServiceId ?? null);
  const [openApp, setOpenApp] = useState<{ applicationNo: string; statusLabel: string } | null>(null);
  const [checking, setChecking] = useState(false);

  const countries = useQuery({ queryKey: ['countries'], queryFn: () => get<Country[]>('/countries') });
  const missions = useQuery({ queryKey: ['missions', countryId], queryFn: () => get<MissionRow[]>(`/countries/${countryId}/missions`), enabled: !!countryId });
  const mission = useQuery({ queryKey: ['mission', missionId], queryFn: () => get<MissionDetail>(`/missions/${missionId}`), enabled: !!missionId });
  const info = useQuery({ queryKey: ['mission-service', msId], queryFn: () => get<MissionServiceInfo>(`/mission-services/${msId}`), enabled: !!msId });

  // Pre-select from "Apply for this service" on the landing page
  useEffect(() => {
    if (info.data && !countryId && !missionId) {
      setCountryId(info.data.mission.countryId);
      setMissionId(info.data.mission.id);
    }
  }, [info.data, countryId, missionId]);

  const proceed = async () => {
    if (!info.data) return;
    setChecking(true);
    try {
      const { open } = await get<{ open: { applicationNo: string; statusLabel: string } | null }>(`/applications/open-check?missionServiceId=${info.data.id}`);
      if (open) setOpenApp(open);
      else onContinue(info.data);
    } finally {
      setChecking(false);
    }
  };

  const ms = info.data && info.data.id === msId ? info.data : null;
  return (
    <div className={styles.stack}>
      <div className={styles.grid3}>
        <Combobox
          label="Country"
          required
          placeholder={countries.isLoading ? 'Loading…' : 'Type or choose a country'}
          options={(countries.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
          value={countryId}
          onChange={(v) => {
            setCountryId(v);
            setMissionId(null);
            setMsId(null);
          }}
        />
        <Combobox
          label="Mission"
          required
          disabled={!countryId}
          placeholder={countryId ? 'Type or choose a Mission' : 'Choose a country first'}
          options={(missions.data ?? []).map((m) => ({ value: m.id, label: m.name, hint: m.city }))}
          value={missionId}
          onChange={(v) => {
            setMissionId(v);
            setMsId(null);
          }}
        />
        <Combobox
          label="Service"
          required
          disabled={!missionId}
          placeholder={missionId ? 'Choose a service' : 'Choose a Mission first'}
          options={(mission.data?.services ?? []).map((s) => ({ value: s.missionServiceId, label: s.name }))}
          value={msId}
          onChange={setMsId}
        />
      </div>

      <div aria-live="polite">
        {ms && (
          <section className={styles.infoPanel} aria-labelledby="svc-info">
            <h3 id="svc-info" className={styles.h3}>
              {ms.service.name}
            </h3>
            <p>{clean(ms.service.description)}</p>
            <dl className={styles.facts}>
              <div>
                <dt>Who can apply</dt>
                <dd>{clean(ms.service.eligibility)}</dd>
              </div>
              <div>
                <dt>Fee</dt>
                <dd>
                  {ms.feeCurrency} {ms.feeAmount}, payable at the consulate after approval
                </dd>
              </div>
              <div>
                <dt>Approval process</dt>
                <dd>{ms.approvalLevels === 1 ? 'Single-level: decided by the consular officer' : `${ms.approvalLevels} levels of approval`}</dd>
              </div>
              <div>
                <dt>Mission</dt>
                <dd>
                  {ms.mission.name}, {ms.mission.address}
                  <br />
                  {ms.mission.workingHours} · {ms.mission.timezone.replace('_', ' ')} time
                </dd>
              </div>
            </dl>
            {ms.instructions && (
              <div className={styles.instructions}>
                <strong>Mission instructions:</strong> {clean(ms.instructions)}
              </div>
            )}
            <h4 className={styles.h4}>Documents required</h4>
            <ul className={styles.docList}>
              {ms.documents.map((d) => (
                <li key={d.id}>
                  <span className={d.mandatory ? styles.tagMandatory : styles.tagOptional}>{d.mandatory ? 'Mandatory' : 'Optional'}</span>
                  <span>
                    <strong>{d.name}</strong> – {d.instruction}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <div className={styles.actions}>
        <Button onClick={() => void proceed()} disabled={!ms || checking} disabledReason={!ms ? 'Choose a country, Mission and service first' : undefined}>
          {checking ? 'Checking…' : 'Continue to form'}
        </Button>
      </div>

      <Modal
        open={!!openApp}
        title="You already have an open application"
        tone="warning"
        onClose={() => setOpenApp(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpenApp(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                setOpenApp(null);
                if (ms) onContinue(ms);
              }}
            >
              Continue anyway
            </Button>
          </>
        }
      >
        <p>
          You already have an open application ({openApp?.applicationNo}, {openApp?.statusLabel?.toLowerCase()}) for this service at this Mission.
          Continue anyway?
        </p>
      </Modal>
    </div>
  );
}
