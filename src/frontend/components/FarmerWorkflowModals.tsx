import React, { useState } from 'react';
import {
  DomainRole,
  FarmLifecycleStatus,
  FarmResponseDto,
  LandParcelResponseDto,
  LandRelationshipType,
  PlotLifecycleStatus,
  PlotResponseDto,
} from '../../backend/core-domain/dto/core-domain.dto';
import {
  convertAreaToHectares,
  convertHectaresToUnit,
  GeoJsonPolygon,
  SupportedAreaUnit,
} from '../../backend/core-domain/spatial/geospatial-validation.service';
import {
  FarmerTranslations,
  INDIAN_LOCATION_PRESETS,
} from '../i18n/farmer-translations';
import {
  hectaresToAcres,
  PlotSubdivisionPreset,
} from '../spatial/farmer-boundary-helper';
import { BoundaryMapPreview, PlotOverlayItem } from './BoundaryMapPreview';
import { FarmerVoiceInputButton } from './FarmerVoiceAndPwa';

export interface FarmModalProps {
  readonly mode: 'CREATE_FARM' | 'EDIT_FARM';
  readonly t: FarmerTranslations;
  readonly isSubmitting: boolean;
  readonly farmNameInput: string;
  readonly setFarmNameInput: (v: string) => void;
  readonly farmStateCode: string;
  readonly onStateChange: (v: string) => void;
  readonly farmDistrictName: string;
  readonly onDistrictChange: (v: string) => void;
  readonly farmTalukaName: string;
  readonly onTalukaChange: (v: string) => void;
  readonly farmVillageName: string;
  readonly setFarmVillageName: (v: string) => void;
  readonly farmAreaHaInput: string;
  readonly setFarmAreaHaInput: (v: string) => void;
  readonly farmNotesInput: string;
  readonly setFarmNotesInput: (v: string) => void;
  readonly farmStatusInput: FarmLifecycleStatus;
  readonly setFarmStatusInput: (v: FarmLifecycleStatus) => void;
  readonly onSubmit: (e: React.FormEvent) => void;
  readonly onCancel: () => void;
}

export const FarmWorkflowModal: React.FC<FarmModalProps> = ({
  mode,
  t,
  isSubmitting,
  farmNameInput,
  setFarmNameInput,
  farmStateCode,
  onStateChange,
  farmDistrictName,
  onDistrictChange,
  farmTalukaName,
  onTalukaChange,
  farmVillageName,
  setFarmVillageName,
  farmAreaHaInput,
  setFarmAreaHaInput,
  farmNotesInput,
  setFarmNotesInput,
  farmStatusInput,
  setFarmStatusInput,
  onSubmit,
  onCancel,
}) => {
  const currentStatePreset =
    INDIAN_LOCATION_PRESETS.find((s) => s.stateCode === farmStateCode) ??
    INDIAN_LOCATION_PRESETS[0];
  const currentDistrictPreset =
    currentStatePreset.districts.find(
      (d) => d.districtName === farmDistrictName
    ) ?? currentStatePreset.districts[0];
  const currentTalukaPreset =
    currentDistrictPreset.talukas.find(
      (tl) => tl.talukaName === farmTalukaName
    ) ?? currentDistrictPreset.talukas[0];

  const areaNum = Number.parseFloat(farmAreaHaInput) || 0;
  const [selectedUnit, setSelectedUnit] =
    useState<SupportedAreaUnit>('HECTARE');
  const [unitValueInput, setUnitValueInput] = useState<string>(farmAreaHaInput);

  const handleUnitChange = (nextUnit: SupportedAreaUnit) => {
    setSelectedUnit(nextUnit);
    const currentHa = Number.parseFloat(farmAreaHaInput);
    if (Number.isFinite(currentHa) && currentHa > 0) {
      setUnitValueInput(String(convertHectaresToUnit(currentHa, nextUnit)));
    }
  };

  const handleUnitValueInput = (raw: string) => {
    setUnitValueInput(raw);
    const parsed = Number.parseFloat(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      const ha = convertAreaToHectares(parsed, selectedUnit);
      setFarmAreaHaInput(String(ha));
    } else {
      setFarmAreaHaInput(raw);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="farm-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-6 shadow-xl sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2
              id="farm-modal-title"
              className="font-display text-xl font-bold text-slate-900"
            >
              {mode === 'CREATE_FARM' ? t.createFarmTitle : t.editFarmTitle}
            </h2>
            <p className="text-xs text-slate-500">{t.mandatoryFieldsNote}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] rounded-xl px-3 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            {t.cancelButton}
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="farm-name-input"
              className="block text-sm font-semibold text-slate-800"
            >
              {t.farmNameLabel} *
            </label>
            <input
              id="farm-name-input"
              type="text"
              required
              value={farmNameInput}
              onChange={(e) => setFarmNameInput(e.target.value)}
              placeholder={t.farmNamePlaceholder}
              className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
            <FarmerVoiceInputButton
              t={t}
              locale="mr"
              fieldContext="FARM_NAME"
              currentValue={farmNameInput}
              onConfirmInsert={(text) => setFarmNameInput(text)}
              testIdPrefix="voice-farm-name"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[
                'Sahyadri Grape & Onion Farm',
                'Godavari Krupa Krishi Farm',
                'Shivar Organic Farm',
              ].map((presetName) => (
                <button
                  key={presetName}
                  type="button"
                  onClick={() => setFarmNameInput(presetName)}
                  className="min-h-[34px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-900 whitespace-nowrap shrink-0"
                >
                  {presetName}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="farm-state-select"
                className="block text-sm font-semibold text-slate-800"
              >
                {t.stateLabel} *
              </label>
              <select
                id="farm-state-select"
                value={farmStateCode}
                onChange={(e) => onStateChange(e.target.value)}
                disabled={mode === 'EDIT_FARM'}
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                {INDIAN_LOCATION_PRESETS.map((st) => (
                  <option key={st.stateCode} value={st.stateCode}>
                    {st.stateLabels.en} ({st.stateCode})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="farm-district-select"
                className="block text-sm font-semibold text-slate-800"
              >
                {t.districtLabel} *
              </label>
              <select
                id="farm-district-select"
                value={farmDistrictName}
                onChange={(e) => onDistrictChange(e.target.value)}
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                {currentStatePreset.districts.map((dist) => (
                  <option key={dist.districtName} value={dist.districtName}>
                    {dist.districtName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="farm-taluka-select"
                className="block text-sm font-semibold text-slate-800"
              >
                {t.talukaLabel} *
              </label>
              <select
                id="farm-taluka-select"
                value={farmTalukaName}
                onChange={(e) => onTalukaChange(e.target.value)}
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                {currentDistrictPreset.talukas.map((tal) => (
                  <option key={tal.talukaName} value={tal.talukaName}>
                    {tal.talukaName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="farm-village-input"
                className="block text-sm font-semibold text-slate-800"
              >
                {t.villageLabel} *
              </label>
              <input
                id="farm-village-input"
                type="text"
                required
                list="village-preset-options"
                value={farmVillageName}
                onChange={(e) => setFarmVillageName(e.target.value)}
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
              <datalist id="village-preset-options">
                {currentTalukaPreset.villages.map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <label
                htmlFor="farm-area-input"
                className="block text-sm font-semibold text-slate-800"
              >
                {t.totalAreaHectaresLabel} *
              </label>
              <span className="text-xs font-medium text-emerald-800 tabular-nums">
                {t.convertedHectaresPreviewLabel}: {areaNum.toFixed(4)}{' '}
                {t.unitHectares} (≈ {hectaresToAcres(areaNum)} {t.unitAcres})
              </span>
            </div>
            <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                id="farm-area-input"
                type="number"
                step="0.0001"
                min="0.001"
                max="50000"
                required
                value={
                  selectedUnit === 'HECTARE' ? farmAreaHaInput : unitValueInput
                }
                onChange={(e) => {
                  if (selectedUnit === 'HECTARE') {
                    setFarmAreaHaInput(e.target.value);
                    setUnitValueInput(e.target.value);
                  } else {
                    handleUnitValueInput(e.target.value);
                  }
                }}
                className="sm:col-span-2 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none"
              />
              <select
                aria-label={t.areaUnitLabel}
                data-testid="farm-area-unit-select"
                value={selectedUnit}
                onChange={(e) =>
                  handleUnitChange(e.target.value as SupportedAreaUnit)
                }
                className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-emerald-700 focus:outline-none"
              >
                <option value="HECTARE">{t.unitHectareOption}</option>
                <option value="ACRE">{t.unitAcreOption}</option>
                <option value="GUNTHA">{t.unitGunthaOption}</option>
                <option value="SQ_METER">{t.unitSqMeterOption}</option>
              </select>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {['1.0', '2.0', '4.0', '5.0', '10.0'].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    setSelectedUnit('HECTARE');
                    setFarmAreaHaInput(val);
                    setUnitValueInput(val);
                  }}
                  className="min-h-[34px] rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-900 tabular-nums whitespace-nowrap shrink-0"
                >
                  {val} {t.unitHectares} ({hectaresToAcres(Number(val))}{' '}
                  {t.unitAcres})
                </button>
              ))}
            </div>
          </div>

          {mode === 'EDIT_FARM' && (
            <div>
              <label
                htmlFor="farm-status-select"
                className="block text-sm font-semibold text-slate-800"
              >
                {t.farmStatusLabel}
              </label>
              <select
                id="farm-status-select"
                value={farmStatusInput}
                onChange={(e) =>
                  setFarmStatusInput(e.target.value as FarmLifecycleStatus)
                }
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                <option value="ACTIVE">Active Farm</option>
                <option value="SETUP_IN_PROGRESS">Setup in Progress</option>
                <option value="ARCHIVED">Archived Farm</option>
              </select>
            </div>
          )}

          <div>
            <label
              htmlFor="farm-notes-input"
              className="block text-sm font-semibold text-slate-800"
            >
              {t.farmNotesLabel}{' '}
              <span className="text-xs font-normal text-slate-500">
                ({t.optionalTag})
              </span>
            </label>
            <input
              id="farm-notes-input"
              type="text"
              value={farmNotesInput}
              onChange={(e) => setFarmNotesInput(e.target.value)}
              placeholder={t.farmNotesPlaceholder}
              className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
            <FarmerVoiceInputButton
              t={t}
              locale="mr"
              fieldContext="FARM_NOTES"
              currentValue={farmNotesInput}
              onConfirmInsert={(text) => setFarmNotesInput(text)}
              testIdPrefix="voice-farm-notes"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[46px] rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              {t.cancelButton}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="min-h-[46px] rounded-xl bg-emerald-800 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {isSubmitting ? t.savingLabel : t.saveFarmButton}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export interface ParcelModalProps {
  readonly mode: 'CREATE_PARCEL' | 'EDIT_PARCEL';
  readonly t: FarmerTranslations;
  readonly isSubmitting: boolean;
  readonly farms: readonly FarmResponseDto[];
  readonly parcelFarmIdInput: string;
  readonly setParcelFarmIdInput: (v: string) => void;
  readonly parcelNameInput: string;
  readonly setParcelNameInput: (v: string) => void;
  readonly parcelSurveyInput: string;
  readonly setParcelSurveyInput: (v: string) => void;
  readonly parcelAreaHaInput: string;
  readonly setParcelAreaHaInput: (v: string) => void;
  readonly parcelInitialMode: 'PROVISIONAL' | 'DRAFT';
  readonly setParcelInitialMode: (v: 'PROVISIONAL' | 'DRAFT') => void;
  readonly parcelRelationshipType: LandRelationshipType;
  readonly setParcelRelationshipType: (v: LandRelationshipType) => void;
  readonly parcelLandownerName: string;
  readonly setParcelLandownerName: (v: string) => void;
  readonly parcelGrantOperational: boolean;
  readonly setParcelGrantOperational: (v: boolean) => void;
  readonly parcelGrantFinancial: boolean;
  readonly setParcelGrantFinancial: (v: boolean) => void;
  readonly previewPolygon: GeoJsonPolygon;
  readonly previewAreaHectares: number;
  readonly onSubmit: (e: React.FormEvent) => void;
  readonly onCancel: () => void;
}

export const ParcelWorkflowModal: React.FC<ParcelModalProps> = ({
  mode,
  t,
  isSubmitting,
  farms,
  parcelFarmIdInput,
  setParcelFarmIdInput,
  parcelNameInput,
  setParcelNameInput,
  parcelSurveyInput,
  setParcelSurveyInput,
  parcelAreaHaInput,
  setParcelAreaHaInput,
  parcelInitialMode,
  setParcelInitialMode,
  parcelRelationshipType,
  setParcelRelationshipType,
  parcelLandownerName,
  setParcelLandownerName,
  parcelGrantOperational,
  setParcelGrantOperational,
  parcelGrantFinancial,
  setParcelGrantFinancial,
  previewPolygon,
  previewAreaHectares,
  onSubmit,
  onCancel,
}) => {
  const areaNum = Number.parseFloat(parcelAreaHaInput) || 0;
  const [selectedParcelUnit, setSelectedParcelUnit] =
    useState<SupportedAreaUnit>('HECTARE');
  const [parcelUnitValueInput, setParcelUnitValueInput] =
    useState<string>(parcelAreaHaInput);

  const handleParcelUnitChange = (nextUnit: SupportedAreaUnit) => {
    setSelectedParcelUnit(nextUnit);
    const currentHa = Number.parseFloat(parcelAreaHaInput);
    if (Number.isFinite(currentHa) && currentHa > 0) {
      setParcelUnitValueInput(
        String(convertHectaresToUnit(currentHa, nextUnit))
      );
    }
  };

  const handleParcelUnitValueInput = (raw: string) => {
    setParcelUnitValueInput(raw);
    const parsed = Number.parseFloat(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      const ha = convertAreaToHectares(parsed, selectedParcelUnit);
      setParcelAreaHaInput(String(ha));
    } else {
      setParcelAreaHaInput(raw);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="parcel-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-6 shadow-xl sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2
              id="parcel-modal-title"
              className="font-display text-xl font-bold text-slate-900"
            >
              {mode === 'CREATE_PARCEL'
                ? t.createParcelTitle
                : t.editParcelTitle}
            </h2>
            <p className="text-xs text-slate-500">{t.mandatoryFieldsNote}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] rounded-xl px-3 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            {t.cancelButton}
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          {mode === 'CREATE_PARCEL' && farms.length > 1 && (
            <div>
              <label
                htmlFor="parcel-farm-select"
                className="block text-sm font-semibold text-slate-800"
              >
                {t.navFarms} *
              </label>
              <select
                id="parcel-farm-select"
                value={parcelFarmIdInput}
                onChange={(e) => setParcelFarmIdInput(e.target.value)}
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                {farms.map((f) => (
                  <option key={f.farmId} value={f.farmId}>
                    {f.farmName} ({f.location.villageName})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="parcel-survey-input"
                className="block text-sm font-semibold text-slate-800"
              >
                {t.surveyGatNumberLabel} *
              </label>
              <input
                id="parcel-survey-input"
                type="text"
                required
                value={parcelSurveyInput}
                onChange={(e) => setParcelSurveyInput(e.target.value)}
                placeholder={t.surveyGatNumberPlaceholder}
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {['142/A', '88/1', '215/B', '44/2'].map((gat) => (
                  <button
                    key={gat}
                    type="button"
                    onClick={() => {
                      setParcelSurveyInput(gat);
                      if (!parcelNameInput) {
                        setParcelNameInput(`Gat ${gat} Canal Field`);
                      }
                    }}
                    className="min-h-[32px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-900 whitespace-nowrap shrink-0"
                  >
                    Gat {gat}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="parcel-name-input"
                className="block text-sm font-semibold text-slate-800"
              >
                {t.parcelNameLabel} *
              </label>
              <input
                id="parcel-name-input"
                type="text"
                required
                value={parcelNameInput}
                onChange={(e) => setParcelNameInput(e.target.value)}
                placeholder={t.parcelNamePlaceholder}
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              />
              <FarmerVoiceInputButton
                t={t}
                locale="mr"
                fieldContext="PARCEL_NOTES"
                currentValue={parcelNameInput}
                onConfirmInsert={(text) => setParcelNameInput(text)}
                testIdPrefix="voice-parcel-name"
              />
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <label
                htmlFor="parcel-area-input"
                className="block text-sm font-semibold text-slate-800"
              >
                {t.parcelAreaHectaresLabel} *
              </label>
              <span className="text-xs font-medium text-emerald-800 tabular-nums">
                {t.convertedHectaresPreviewLabel}: {areaNum.toFixed(4)}{' '}
                {t.unitHectares} (≈ {hectaresToAcres(areaNum)} {t.unitAcres})
              </span>
            </div>
            <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                id="parcel-area-input"
                type="number"
                step="0.0001"
                min="0.001"
                max="5000"
                required
                value={
                  selectedParcelUnit === 'HECTARE'
                    ? parcelAreaHaInput
                    : parcelUnitValueInput
                }
                onChange={(e) => {
                  if (selectedParcelUnit === 'HECTARE') {
                    setParcelAreaHaInput(e.target.value);
                    setParcelUnitValueInput(e.target.value);
                  } else {
                    handleParcelUnitValueInput(e.target.value);
                  }
                }}
                className="sm:col-span-2 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 tabular-nums focus:border-emerald-700 focus:outline-none"
              />
              <select
                aria-label={t.areaUnitLabel}
                data-testid="parcel-area-unit-select"
                value={selectedParcelUnit}
                onChange={(e) =>
                  handleParcelUnitChange(e.target.value as SupportedAreaUnit)
                }
                className="w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-emerald-700 focus:outline-none"
              >
                <option value="HECTARE">{t.unitHectareOption}</option>
                <option value="ACRE">{t.unitAcreOption}</option>
                <option value="GUNTHA">{t.unitGunthaOption}</option>
                <option value="SQ_METER">{t.unitSqMeterOption}</option>
              </select>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {['1.0', '2.0', '4.0', '4.64'].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    setSelectedParcelUnit('HECTARE');
                    setParcelAreaHaInput(val);
                    setParcelUnitValueInput(val);
                  }}
                  className="min-h-[34px] rounded-lg border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-900 tabular-nums whitespace-nowrap shrink-0"
                >
                  {val} {t.unitHectares} ({hectaresToAcres(Number(val))}{' '}
                  {t.unitAcres})
                </button>
              ))}
            </div>
          </div>

          {mode === 'CREATE_PARCEL' && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="parcel-relationship-select"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    {t.ownershipRelationshipLabel}
                  </label>
                  <select
                    id="parcel-relationship-select"
                    value={parcelRelationshipType}
                    onChange={(e) =>
                      setParcelRelationshipType(
                        e.target.value as LandRelationshipType
                      )
                    }
                    className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  >
                    <option value="OWNER">{t.relationshipOwner}</option>
                    <option value="CO_OWNER">{t.relationshipCoOwner}</option>
                    <option value="LEASEHOLDER">
                      {t.relationshipLeaseholder}
                    </option>
                    <option value="SHARE_CROPPER_BATAI">
                      {t.relationshipBatai}
                    </option>
                    <option value="FAMILY_OPERATOR">
                      {t.relationshipFamily}
                    </option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="parcel-landowner-input"
                    className="block text-sm font-semibold text-slate-800"
                  >
                    {t.landownerNameLabel}
                  </label>
                  <input
                    id="parcel-landowner-input"
                    type="text"
                    value={parcelLandownerName}
                    onChange={(e) => setParcelLandownerName(e.target.value)}
                    className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                <p className="text-xs font-semibold text-slate-700">
                  {t.parcelInitialModeLabel}
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setParcelInitialMode('PROVISIONAL')}
                    className={`min-h-[44px] rounded-xl border p-2.5 text-left text-xs font-medium transition-colors ${
                      parcelInitialMode === 'PROVISIONAL'
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-950 font-semibold'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    {t.parcelModeProvisional}
                  </button>
                  <button
                    type="button"
                    onClick={() => setParcelInitialMode('DRAFT')}
                    className={`min-h-[44px] rounded-xl border p-2.5 text-left text-xs font-medium transition-colors ${
                      parcelInitialMode === 'DRAFT'
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-950 font-semibold'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    {t.parcelModeDraft}
                  </button>
                </div>

                <div className="pt-2 space-y-1.5">
                  <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={parcelGrantOperational}
                      onChange={(e) =>
                        setParcelGrantOperational(e.target.checked)
                      }
                      className="h-4 w-4 rounded border-slate-300 text-emerald-800"
                    />
                    <span>{t.grantOperationalAccessLabel}</span>
                  </label>
                  <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={parcelGrantFinancial}
                      onChange={(e) =>
                        setParcelGrantFinancial(e.target.checked)
                      }
                      className="h-4 w-4 rounded border-slate-300 text-emerald-800"
                    />
                    <span>{t.grantFinancialAccessLabel}</span>
                  </label>
                </div>
              </div>
            </>
          )}

          {/* Field Boundary Live SVG Preview */}
          <div>
            <p className="text-sm font-semibold text-slate-800">
              {t.boundarySectionTitle}
            </p>
            <p className="mb-2 text-xs text-slate-500">
              {t.boundarySectionHelp}
            </p>
            <BoundaryMapPreview
              parcelName={parcelNameInput || '7/12 Gat Land Boundary'}
              parcelAreaHectares={previewAreaHectares}
              parcelBoundary={previewPolygon}
              unitHectaresLabel={t.unitHectares}
              unitAcresLabel={t.unitAcres}
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[46px] rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              {t.cancelButton}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="min-h-[46px] rounded-xl bg-emerald-800 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {isSubmitting ? t.savingLabel : t.saveParcelButton}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export interface PlotModalProps {
  readonly mode: 'CREATE_PLOT' | 'EDIT_PLOT';
  readonly t: FarmerTranslations;
  readonly isSubmitting: boolean;
  readonly parcels: readonly LandParcelResponseDto[];
  readonly existingPlotsInParcel: readonly PlotResponseDto[];
  readonly plotParcelIdInput: string;
  readonly onSelectParentParcel: (parcelId: string) => void;
  readonly plotNameInput: string;
  readonly setPlotNameInput: (v: string) => void;
  readonly plotSubdivisionPreset: PlotSubdivisionPreset;
  readonly onSelectPreset: (preset: PlotSubdivisionPreset) => void;
  readonly plotAreaHaInput: string;
  readonly plotSoilType: string;
  readonly setPlotSoilType: (v: string) => void;
  readonly plotIrrigationSource: string;
  readonly setPlotIrrigationSource: (v: string) => void;
  readonly plotStatusInput: PlotLifecycleStatus;
  readonly setPlotStatusInput: (v: PlotLifecycleStatus) => void;
  readonly parentParcel: LandParcelResponseDto | null;
  readonly previewPlotBoundary: GeoJsonPolygon | null;
  readonly onSubmit: (e: React.FormEvent) => void;
  readonly onCancel: () => void;
}

export const PlotWorkflowModal: React.FC<PlotModalProps> = ({
  mode,
  t,
  isSubmitting,
  parcels,
  existingPlotsInParcel,
  plotParcelIdInput,
  onSelectParentParcel,
  plotNameInput,
  setPlotNameInput,
  plotSubdivisionPreset,
  onSelectPreset,
  plotAreaHaInput,
  plotSoilType,
  setPlotSoilType,
  plotIrrigationSource,
  setPlotIrrigationSource,
  plotStatusInput,
  setPlotStatusInput,
  parentParcel,
  previewPlotBoundary,
  onSubmit,
  onCancel,
}) => {
  const areaNum = Number.parseFloat(plotAreaHaInput) || 0;

  const existingOverlays: PlotOverlayItem[] = existingPlotsInParcel.map(
    (pl) => ({
      id: pl.plotId,
      name: pl.plotName,
      areaHectares: pl.computedAreaHectares,
      status: pl.farmerFriendlyStatusLabel,
      boundary: pl.boundaryGeoJson,
    })
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="plot-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-slate-200 bg-white p-6 shadow-xl sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2
              id="plot-modal-title"
              className="font-display text-xl font-bold text-slate-900"
            >
              {mode === 'CREATE_PLOT' ? t.createPlotTitle : t.editPlotTitle}
            </h2>
            <p className="text-xs text-slate-500">{t.mandatoryFieldsNote}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[44px] rounded-xl px-3 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            {t.cancelButton}
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          {mode === 'CREATE_PLOT' && (
            <div>
              <label
                htmlFor="plot-parcel-select"
                className="block text-sm font-semibold text-slate-800"
              >
                {t.selectParentParcelLabel} *
              </label>
              <select
                id="plot-parcel-select"
                value={plotParcelIdInput}
                onChange={(e) => onSelectParentParcel(e.target.value)}
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                {parcels.map((p) => (
                  <option key={p.parcelId} value={p.parcelId}>
                    {p.parcelName} ({t.surveyLabelShort} {p.surveyOrGatNumber} ·{' '}
                    {p.computedAreaHectares} {t.unitHectares})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label
              htmlFor="plot-name-input"
              className="block text-sm font-semibold text-slate-800"
            >
              {t.plotNameLabel} *
            </label>
            <input
              id="plot-name-input"
              type="text"
              required
              value={plotNameInput}
              onChange={(e) => setPlotNameInput(e.target.value)}
              placeholder={t.plotNamePlaceholder}
              className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
            <FarmerVoiceInputButton
              t={t}
              locale="mr"
              fieldContext="PLOT_NOTES"
              currentValue={plotNameInput}
              onConfirmInsert={(text) => setPlotNameInput(text)}
              testIdPrefix="voice-plot-name"
            />
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {[
                'West Grape Block A1',
                'East Onion Block A2',
                'Pomegranate Drip Block',
                'Soybean Kharif Block',
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setPlotNameInput(sample)}
                  className="min-h-[32px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-900 whitespace-nowrap shrink-0"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>

          {mode === 'CREATE_PLOT' && (
            <div>
              <label className="block text-sm font-semibold text-slate-800">
                {t.plotPositionPresetLabel} *
              </label>
              <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(
                  [
                    { id: 'WEST_HALF', label: t.plotPositionWest },
                    { id: 'EAST_HALF', label: t.plotPositionEast },
                    { id: 'NORTH_QUARTER', label: t.plotPositionNorth },
                    { id: 'SOUTH_QUARTER', label: t.plotPositionSouth },
                    { id: 'FULL_PARCEL', label: t.plotPositionFull },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSelectPreset(opt.id)}
                    className={`min-h-[44px] rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors ${
                      plotSubdivisionPreset === opt.id
                        ? 'border-emerald-700 bg-emerald-50 text-emerald-950 font-semibold'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-xs font-medium text-emerald-800 tabular-nums">
                {t.plotAreaHectaresLabel}: {areaNum.toFixed(2)} {t.unitHectares}{' '}
                (≈ {hectaresToAcres(areaNum)} {t.unitAcres})
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="plot-soil-select"
                className="block text-sm font-semibold text-slate-800"
              >
                {t.soilTypeLabel}
              </label>
              <select
                id="plot-soil-select"
                value={plotSoilType}
                onChange={(e) => setPlotSoilType(e.target.value)}
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                <option value="BLACK_COTTON_REGUR">{t.soilBlackCotton}</option>
                <option value="RED_LOAM">{t.soilRedLoam}</option>
                <option value="ALLUVIAL_RIVER">{t.soilAlluvial}</option>
                <option value="LATERITE">{t.soilLaterite}</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="plot-irrigation-select"
                className="block text-sm font-semibold text-slate-800"
              >
                {t.irrigationLabel}
              </label>
              <select
                id="plot-irrigation-select"
                value={plotIrrigationSource}
                onChange={(e) => setPlotIrrigationSource(e.target.value)}
                className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                <option value="DRIP_IRRIGATION">{t.irrigationDrip}</option>
                <option value="WELL_BOREWELL">{t.irrigationWell}</option>
                <option value="CANAL_WATER">{t.irrigationCanal}</option>
                <option value="RAINFED">{t.irrigationRainfed}</option>
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="plot-status-select"
              className="block text-sm font-semibold text-slate-800"
            >
              {t.plotStatusLabel}
            </label>
            <select
              id="plot-status-select"
              value={plotStatusInput}
              onChange={(e) =>
                setPlotStatusInput(e.target.value as PlotLifecycleStatus)
              }
              className="mt-1.5 w-full min-h-[46px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            >
              <option value="ACTIVE">{t.plotStatusActive}</option>
              <option value="FALLOW">{t.plotStatusFallow}</option>
              <option value="DRAFT">{t.plotStatusDraft}</option>
            </select>
          </div>

          {mode === 'CREATE_PLOT' && parentParcel && (
            <BoundaryMapPreview
              parcelName={`${parentParcel.parcelName} (${t.surveyLabelShort} ${parentParcel.surveyOrGatNumber})`}
              parcelAreaHectares={parentParcel.computedAreaHectares}
              parcelBoundary={parentParcel.boundaryGeoJson}
              plots={existingOverlays}
              highlightedPlotBoundary={previewPlotBoundary}
              highlightedPlotLabel={plotNameInput || 'New Plot Preview'}
              unitHectaresLabel={t.unitHectares}
              unitAcresLabel={t.unitAcres}
            />
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[46px] rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              {t.cancelButton}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="min-h-[46px] rounded-xl bg-emerald-800 px-6 py-2.5 text-sm font-semibold text-white hover:bg-emerald-900 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {isSubmitting ? t.savingLabel : t.savePlotButton}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
