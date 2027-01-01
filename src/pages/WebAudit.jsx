import { useState, useEffect, useRef, useCallback } from 'react'
import { Html5Qrcode, Html5QrcodeScannerState } from 'html5-qrcode'
import {
  CameraIcon,
  PhotoIcon,
  PencilSquareIcon,
  ClipboardDocumentListIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  QrCodeIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline'
import { supabase } from '../supabaseClient'
import Card from '../components/ui/Card'
import Button from '../components/ui/Button'
import Badge from '../components/ui/Badge'
import Input from '../components/ui/Input'
import Textarea from '../components/ui/Textarea'
import Select from '../components/ui/Select'
import PageHeader from '../components/ui/PageHeader'

const CONDITIONS = [
  { value: 'Good', label: 'Good - Baik', badge: 'active' },
  { value: 'Needs Maintenance', label: 'Needs Maintenance - Perlu Penyelenggaraan', badge: 'alert' },
  { value: 'Damaged', label: 'Damaged - Rosak', badge: 'danger' },
  { value: 'Missing', label: 'Missing - Hilang', badge: 'warning' },
  { value: 'Recommended for Disposal', label: 'For Disposal - Dicadang Pelupusan', badge: 'neutral' },
]

const USAGE_OPTIONS = [
  { value: 'In Use', label: 'In Use', desc: 'Sedang Digunakan', dot: 'bg-emerald-500' },
  { value: 'Not In Use', label: 'Not In Use', desc: 'Tidak Digunakan', dot: 'bg-slate-400' },
]

const INPUT_TABS = [
  { key: 'manual', Icon: PencilSquareIcon, label: 'Type ID' },
  { key: 'upload', Icon: PhotoIcon, label: 'Upload QR' },
  { key: 'camera', Icon: CameraIcon, label: 'Camera' },
]

const CONDITION_BADGE_VARIANT = {
  Good: 'active',
  'Needs Maintenance': 'alert',
  Damaged: 'danger',
  Missing: 'warning',
  'Recommended for Disposal': 'neutral',
}

function buildLocationPath(locationId, allLocations) {
  if (!locationId || !allLocations.length) return 'Unassigned'
  const map = {}
  allLocations.forEach((l) => {
    map[l.location_id] = l
  })
  const parts = []
  let cur = map[locationId]
  while (cur) {
    parts.unshift(cur.location_name)
    cur = cur.parent_location_id ? map[cur.parent_location_id] : null
  }
  return parts.join(' › ') || 'Unassigned'
}

function getShortLocationName(locationId, allLocations) {
  if (!locationId || !allLocations.length) return 'Unassigned'
  const found = allLocations.find((l) => l.location_id === locationId)
  return found?.location_name || 'Unassigned'
}

function formatShortDate(value) {
  if (!value) return null
  return new Date(value).toLocaleDateString('en-MY', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

// Overrides unlayered global max-width: 240px in index.css so <colgroup> widths hold
const CELL_UNLOCK = { maxWidth: 'none' }

async function fetchPendingAuditRequests(schoolId) {
  if (!schoolId) {
    return { pendingAssets: [], locations: [], lastAuditedMap: {} }
  }

  const [assetsRes, locsRes] = await Promise.all([
    supabase
      .from('assets')
      .select('asset_id, asset_name, registration_no, qr_code_id, category, status, csp_height, location_id')
      .eq('school_id', schoolId)
      .eq('status', 'Audit Requested')
      .order('created_at', { ascending: false }),
    supabase
      .from('locations')
      .select('location_id, location_name, parent_location_id')
      .eq('school_id', schoolId),
  ])

  const pendingAssets = assetsRes.data || []
  const locations = locsRes.data || []
  const lastAuditedMap = {}

  if (pendingAssets.length > 0) {
    const assetIds = pendingAssets.map((a) => a.asset_id)
    const { data: inspections } = await supabase
      .from('asset_inspection')
      .select('asset_id, verified_at')
      .in('asset_id', assetIds)
      .order('verified_at', { ascending: false })

    ;(inspections || []).forEach((row) => {
      if (!lastAuditedMap[row.asset_id] && row.verified_at) {
        lastAuditedMap[row.asset_id] = row.verified_at
      }
    })
  }

  return { pendingAssets, locations, lastAuditedMap }
}

function QrScannerBox({ onDecoded, onClose, lastScannedCode }) {
  const containerId = 'audit-qr-reader'
  const [errorMsg, setErrorMsg] = useState('')
  const lastDecodedRef = useRef({ code: '', at: 0 })
  const onDecodedRef = useRef(onDecoded)

  useEffect(() => {
    onDecodedRef.current = onDecoded
  }, [onDecoded])

  useEffect(() => {
    let cancelled = false
    let html5QrCode = null
    let startPromise = null

    const safeStopAndClear = async (instance) => {
      if (!instance) return
      try {
        const state = instance.getState?.()
        if (
          state === Html5QrcodeScannerState.SCANNING ||
          state === Html5QrcodeScannerState.PAUSED
        ) {
          await instance.stop()
        }
      } catch {
        // Ignore if scanner already stopped
      }
      try {
        await instance.clear()
      } catch {
        // Ignore DOM cleanup errors
      }
    }

    const startScanner = async () => {
      try {
        const el = document.getElementById(containerId)
        if (!el || cancelled) return

        html5QrCode = new Html5Qrcode(containerId)
        startPromise = html5QrCode.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decodedText) => {
            if (cancelled) return
            const normalized = decodedText.trim().toUpperCase()
            const now = Date.now()
            if (
              lastDecodedRef.current.code === normalized &&
              now - lastDecodedRef.current.at < 2500
            ) {
              return
            }
            lastDecodedRef.current = { code: normalized, at: now }
            onDecodedRef.current(normalized)
          },
          () => {},
        )

        await startPromise
        if (cancelled) {
          await safeStopAndClear(html5QrCode)
        }
      } catch (err) {
        if (cancelled) return
        const isInsecureContext =
          typeof window !== 'undefined' &&
          !window.isSecureContext &&
          window.location.hostname !== 'localhost'

        setErrorMsg(
          isInsecureContext
            ? 'Camera access requires HTTPS or localhost. Use Type ID or Upload QR instead.'
            : err?.message ||
                'Could not start camera. Check browser permissions or use Type ID.',
        )
      }
    }

    const rafId = requestAnimationFrame(() => {
      void startScanner()
    })

    return () => {
      cancelled = true
      cancelAnimationFrame(rafId)
      const instance = html5QrCode
      html5QrCode = null
      if (instance) {
        const pending = startPromise ? startPromise.catch(() => {}) : Promise.resolve()
        pending.finally(() => {
          void safeStopAndClear(instance)
        })
      }
    }
  }, [])

  return (
    <div className="p-4 border border-slate-200 rounded-xl bg-slate-50 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
          <QrCodeIcon className="w-5 h-5 text-teal-600 shrink-0" />
          <span>QR Camera Scanner</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg hover:bg-slate-200 text-slate-500 transition-colors"
          title="Close camera"
        >
          <XMarkIcon className="w-5 h-5" />
        </button>
      </div>

      {lastScannedCode && !errorMsg && (
        <div className="text-xs text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-3 py-1.5 font-medium">
          Last scanned: <span className="font-mono font-bold">{lastScannedCode}</span>
        </div>
      )}

      {errorMsg ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
          {errorMsg}
        </div>
      ) : (
        <div
          id={containerId}
          className="w-full max-w-sm mx-auto min-h-60 overflow-hidden rounded-xl bg-slate-900"
        />
      )}
    </div>
  )
}

export default function WebAudit({ user, schoolId, onAuditsChanged }) {
  const [inputTab, setInputTab] = useState('manual')
  const [manualInput, setManualInput] = useState('')
  const [cameraOpen, setCameraOpen] = useState(false)
  const [lastScannedCode, setLastScannedCode] = useState('')

  const [uploadError, setUploadError] = useState(null)
  const [uploadLoading, setUploadLoading] = useState(false)

  const [asset, setAsset] = useState(null)
  const [assetLoading, setAssetLoading] = useState(false)
  const [assetError, setAssetError] = useState(null)
  const [locationPath, setLocationPath] = useState('')

  const [usageStatus, setUsageStatus] = useState('')
  const [physicalCondition, setPhysicalCondition] = useState('')
  const [remarks, setRemarks] = useState('')
  const [followUp, setFollowUp] = useState('')
  const [photoFile, setPhotoFile] = useState(null)
  const [photoPreview, setPhotoPreview] = useState(null)

  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState(null)
  const [submitted, setSubmitted] = useState(null)

  const [recentAudits, setRecentAudits] = useState([])
  const [pendingAuditAssets, setPendingAuditAssets] = useState([])
  const [pendingLoading, setPendingLoading] = useState(false)
  const [auditLocations, setAuditLocations] = useState([])
  const [lastAuditedMap, setLastAuditedMap] = useState({})
  const fileScannerRef = useRef(null)

  const userId = user?.id
  const activeSchoolId = schoolId || user?.school_id

  const fetchRecentAudits = useCallback(async (staffId = userId) => {
    if (!staffId) return
    const today = new Date().toISOString().split('T')[0]
    const { data } = await supabase
      .from('asset_inspection')
      .select('asset_condition, usage_status, inspection_time, assets(asset_name, qr_code_id)')
      .eq('staff_id', staffId)
      .gte('inspection_date', today)
      .order('verified_at', { ascending: false })
      .limit(8)
    if (data) setRecentAudits(data)
  }, [userId])

  const refreshPendingAudits = useCallback(async () => {
    if (!activeSchoolId) return
    setPendingLoading(true)
    try {
      const res = await fetchPendingAuditRequests(activeSchoolId)
      setPendingAuditAssets(res.pendingAssets)
      setAuditLocations(res.locations)
      setLastAuditedMap(res.lastAuditedMap)
    } finally {
      setPendingLoading(false)
    }
  }, [activeSchoolId])

  useEffect(() => {
    if (!userId) return
    queueMicrotask(() => {
      void fetchRecentAudits(userId)
    })
  }, [userId, fetchRecentAudits])

  useEffect(() => {
    if (!activeSchoolId) return
    let ignore = false

    async function loadPending() {
      setPendingLoading(true)
      try {
        const res = await fetchPendingAuditRequests(activeSchoolId)
        if (ignore) return
        setPendingAuditAssets(res.pendingAssets)
        setAuditLocations(res.locations)
        setLastAuditedMap(res.lastAuditedMap)
      } finally {
        if (!ignore) setPendingLoading(false)
      }
    }

    void loadPending()

    const channel = supabase
      .channel(`web-audit-pending-${activeSchoolId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'assets',
          filter: `school_id=eq.${activeSchoolId}`,
        },
        () => {
          void loadPending()
        },
      )
      .subscribe()

    return () => {
      ignore = true
      supabase.removeChannel(channel)
    }
  }, [activeSchoolId])

  const handleStartPendingAudit = useCallback(
    (pendingAsset) => {
      setLocationPath(buildLocationPath(pendingAsset.location_id, auditLocations))
      setLastScannedCode(pendingAsset.qr_code_id || '')
      setAssetError(null)
      setCameraOpen(false)
      setAsset(pendingAsset)
    },
    [auditLocations],
  )

  const lookupAsset = useCallback(async (qrValue) => {
    const normalized = (qrValue || '').trim().toUpperCase()
    if (!normalized) return
    setLastScannedCode(normalized)
    setAssetLoading(true)
    setAssetError(null)
    try {
      const { data: found, error } = await supabase
        .from('assets')
        .select('asset_id, asset_name, registration_no, qr_code_id, category, status, csp_height, location_id')
        .eq('qr_code_id', normalized)
        .single()
      if (error || !found) {
        setAssetError(`No asset found with QR ID "${normalized}". Check the ID or register the asset first.`)
        return
      }
      const { data: allLocs } = await supabase
        .from('locations')
        .select('location_id, location_name, parent_location_id')
      setLocationPath(buildLocationPath(found.location_id, allLocs || []))
      setAsset(found)
      setCameraOpen(false)
    } catch (err) {
      setAssetError('Lookup error: ' + err.message)
    } finally {
      setAssetLoading(false)
    }
  }, [])

  const handleFileUpload = async (file) => {
    if (!file) return
    setUploadLoading(true)
    setUploadError(null)
    try {
      let el = document.getElementById('audit-qr-file-hidden')
      if (!el) {
        el = document.createElement('div')
        el.id = 'audit-qr-file-hidden'
        el.className = 'hidden'
        document.body.appendChild(el)
      }
      if (!fileScannerRef.current) {
        fileScannerRef.current = new Html5Qrcode('audit-qr-file-hidden')
      }
      const decoded = await fileScannerRef.current.scanFile(file, false)
      await lookupAsset(decoded.trim().toUpperCase())
    } catch {
      setUploadError('No QR code detected in this image. Try a clearer photo or use Type ID.')
    } finally {
      setUploadLoading(false)
    }
  }

  const handleReset = () => {
    setCameraOpen(false)
    setAsset(null)
    setAssetError(null)
    setLocationPath('')
    setUsageStatus('')
    setPhysicalCondition('')
    setRemarks('')
    setFollowUp('')
    setPhotoFile(null)
    setPhotoPreview(null)
    setSubmitError(null)
    setSubmitted(null)
    setManualInput('')
    setUploadError(null)
    setInputTab('manual')
  }

  const handleSubmit = async () => {
    if (!usageStatus || !physicalCondition) {
      setSubmitError('Please select both Usage Status and Physical Condition.')
      return
    }
    setSubmitting(true)
    setSubmitError(null)
    try {
      const now = new Date()
      const inspectionDate = now.toISOString().split('T')[0]
      const inspectionTime = now.toTimeString().slice(0, 5)
      let photoUrl = null

      if (photoFile) {
        try {
          const ext = photoFile.name.split('.').pop()
          const path = `audit/${asset.asset_id}-${now.getTime()}.${ext}`
          const { error: upErr } = await supabase.storage
            .from('asset-images')
            .upload(path, photoFile, { contentType: photoFile.type })
          if (!upErr) {
            const { data: urlData } = supabase.storage.from('asset-images').getPublicUrl(path)
            photoUrl = urlData.publicUrl
          }
        } catch (uploadErr) {
          console.debug('Audit photo upload skipped:', uploadErr)
        }
      }

      const { error: insErr } = await supabase.from('asset_inspection').insert([
        {
          asset_id: asset.asset_id,
          staff_id: user?.id || null,
          session_id: null,
          asset_condition: physicalCondition,
          usage_status: usageStatus,
          is_submerged: false,
          inspection_date: inspectionDate,
          inspection_time: inspectionTime,
          inspector_name: user?.full_name || 'Unknown',
          remarks: remarks || null,
          follow_up_action: followUp || null,
          image_url: photoUrl,
          verified_at: now.toISOString(),
        },
      ])
      if (insErr) throw insErr

      const statusMap = {
        Good: 'Active',
        'Needs Maintenance': 'Under Maintenance',
        Damaged: 'Under Maintenance',
        Missing: 'Lost',
        'Recommended for Disposal': asset.status,
      }
      const newStatus = statusMap[physicalCondition] ?? asset.status
      if (newStatus !== asset.status) {
        await supabase.from('assets').update({ status: newStatus }).eq('asset_id', asset.asset_id)
      }

      try {
        await supabase.from('log_history').insert([
          {
            asset_id: asset.asset_id,
            staff_id: user?.id || null,
            log_details: `Audit: Condition=${physicalCondition}, Usage=${usageStatus}`,
            log_timestamp: now.toISOString(),
          },
        ])
      } catch (logErr) {
        console.debug('Audit log history skipped:', logErr)
      }

      await fetchRecentAudits(user?.id)
      await refreshPendingAudits()
      if (onAuditsChanged) onAuditsChanged()
      setSubmitted({
        assetName: asset.asset_name,
        qrId: asset.qr_code_id,
        condition: physicalCondition,
        time: `${inspectionDate} ${inspectionTime}`,
      })
    } catch (err) {
      setSubmitError('Failed to save audit: ' + err.message)
    } finally {
      setSubmitting(false)
    }
  }

  const nowDisplay = new Date().toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })

  if (submitted) {
    return (
      <div className="max-w-5xl mx-auto space-y-6 fade-in">
        <Card accentBar>
          <div className="p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                <CheckCircleIcon className="w-7 h-7 text-emerald-600" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-slate-900">Audit Submitted</h2>
                <p className="text-sm text-slate-500">Recorded at {submitted.time}</p>
              </div>
            </div>
            <div className="flex gap-2.5">
              <Button onClick={handleReset}>
                <CameraIcon className="w-4 h-4" />
                <span>Scan Next</span>
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  void fetchRecentAudits(user?.id)
                  setSubmitted(null)
                }}
              >
                <ClipboardDocumentListIcon className="w-4 h-4" />
                <span>History</span>
              </Button>
            </div>
          </div>
          <div className="p-6 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-bold text-slate-900">{submitted.assetName}</p>
              {submitted.qrId && <p className="font-mono text-xs text-teal-700 mt-0.5">{submitted.qrId}</p>}
            </div>
            <Badge variant={CONDITION_BADGE_VARIANT[submitted.condition] || 'neutral'}>
              {submitted.condition}
            </Badge>
          </div>
        </Card>

        {recentAudits.length > 0 && (
          <Card>
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-800">Today&apos;s Audits</h3>
              <Badge variant="brand">{recentAudits.length}</Badge>
            </div>
            <div className="divide-y divide-slate-100">
              {recentAudits.map((a, i) => (
                <div key={i} className="px-6 py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-800 truncate">{a.assets?.asset_name || '—'}</p>
                    {a.assets?.qr_code_id && (
                      <p className="text-xs font-mono text-teal-700">{a.assets.qr_code_id}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <Badge variant={CONDITION_BADGE_VARIANT[a.asset_condition] || 'neutral'}>
                      {a.asset_condition}
                    </Badge>
                    <span className="text-xs tabular-nums-ops text-slate-500">{a.inspection_time}</span>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    )
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6 fade-in">
      <PageHeader
        title="Asset QR Audit"
        badge={<Badge variant="brand">Web Audit</Badge>}
        subtitle="Look up an asset by code, QR image, or camera, then log usage and physical condition."
        actions={
          recentAudits.length > 0 && !asset ? (
            <div className="shrink-0 flex items-center gap-2.5 bg-slate-50 px-4 py-2 rounded-md border border-slate-200">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Today</span>
              <span className="text-xl font-bold tabular-nums-ops text-teal-700">{recentAudits.length}</span>
            </div>
          ) : null
        }
      />

      {!asset ? (
        <div className="space-y-6">
          {/* PENDING AUDIT REQUESTS QUEUE */}
          <Card className="overflow-hidden border-indigo-200 border-t-4 border-t-indigo-500">
            <div className="px-5 py-4 sm:px-6 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-base md:text-lg font-bold text-slate-800">
                  Pending Audit Requests
                </h2>
                {pendingAuditAssets.length > 0 && (
                  <span className="px-2 py-0.5 text-xs font-bold tabular-nums-ops rounded-full bg-indigo-600 text-white">
                    {pendingAuditAssets.length}
                  </span>
                )}
              </div>
              <span className="text-xs font-medium text-slate-500">
                Assets flagged for physical condition verification
              </span>
            </div>

            {pendingLoading && pendingAuditAssets.length === 0 ? (
              <div className="py-8 px-5 text-center text-sm font-medium text-slate-500">
                Loading pending audit requests...
              </div>
            ) : pendingAuditAssets.length === 0 ? (
              <div className="py-8 px-4 text-center bg-slate-50/70">
                <CheckCircleIcon className="w-8 h-8 text-emerald-500 mx-auto mb-1.5" />
                <p className="text-sm font-bold text-slate-700">
                  No pending audit requests
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Assets marked as Audit Requested will appear here for quick verification.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="table-fixed w-full min-w-[680px] divide-y divide-slate-200 text-sm">
                  <colgroup>
                    <col className="w-[32%]" />
                    <col className="w-[26%]" />
                    <col className="w-[22%]" />
                    <col className="w-[20%]" />
                  </colgroup>
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-5 py-3 text-left align-top text-xs font-bold text-slate-500 uppercase">
                        Asset
                      </th>
                      <th className="px-5 py-3 text-left align-top text-xs font-bold text-slate-500 uppercase">
                        Location
                      </th>
                      <th className="px-5 py-3 text-left align-top text-xs font-bold text-slate-500 uppercase">
                        Last Audited
                      </th>
                      <th className="px-5 py-3 text-right align-top text-xs font-bold text-slate-500 uppercase">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {pendingAuditAssets.map((item) => {
                      const lastVerified = lastAuditedMap[item.asset_id]
                      return (
                        <tr key={item.asset_id} className="hover:bg-slate-50">
                          <td className="px-5 py-3.5 align-top" style={CELL_UNLOCK}>
                            <div className="font-bold text-slate-900 text-sm">
                              {item.asset_name}
                            </div>
                            <div className="font-mono text-xs text-slate-500">
                              {item.qr_code_id || item.asset_id}
                            </div>
                          </td>
                          <td
                            className="px-5 py-3.5 align-top text-slate-700"
                            style={CELL_UNLOCK}
                          >
                            <span title={buildLocationPath(item.location_id, auditLocations)}>
                              {getShortLocationName(item.location_id, auditLocations)}
                            </span>
                          </td>
                          <td
                            className="px-5 py-3.5 align-top whitespace-nowrap"
                            style={CELL_UNLOCK}
                          >
                            {lastVerified ? (
                              <span className="text-xs text-slate-600 tabular-nums-ops whitespace-nowrap">
                                {formatShortDate(lastVerified)}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-500 italic">
                                Never audited
                              </span>
                            )}
                          </td>
                          <td
                            className="px-5 py-3.5 align-top text-right whitespace-nowrap"
                            style={CELL_UNLOCK}
                          >
                            <Button
                              size="sm"
                              onClick={() => handleStartPendingAudit(item)}
                            >
                              Audit Now
                            </Button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-4">
            <Card className="p-6 space-y-5">
              <div className="flex gap-2 flex-wrap border-b border-slate-200 pb-3">
                {INPUT_TABS.map(({ key, Icon, label }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setInputTab(key)
                      setCameraOpen(key === 'camera')
                      setAssetError(null)
                      setUploadError(null)
                    }}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                      inputTab === key
                        ? 'bg-teal-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              {inputTab === 'manual' && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row gap-3 items-end">
                    <div className="flex-1 w-full">
                      <Input
                        label="QR Code ID"
                        value={manualInput}
                        onChange={(e) => setManualInput(e.target.value.toUpperCase())}
                        onKeyDown={(e) => e.key === 'Enter' && void lookupAsset(manualInput)}
                        placeholder="e.g. YBA1346-00001"
                        className="font-mono uppercase tracking-widest"
                      />
                    </div>
                    <Button
                      onClick={() => void lookupAsset(manualInput)}
                      disabled={!manualInput.trim() || assetLoading}
                    >
                      {assetLoading ? 'Searching…' : 'Find Asset'}
                    </Button>
                  </div>
                  <p className="text-xs text-slate-400">
                    Expected tag format: <span className="font-mono">SCHOOLCODE-00000</span>
                  </p>
                </div>
              )}

              {inputTab === 'upload' && (
                <div className="space-y-3">
                  <label className="block cursor-pointer">
                    <div className="border-2 border-dashed border-slate-300 hover:border-teal-500 rounded-xl p-8 text-center transition-colors bg-slate-50/50">
                      <PhotoIcon className="w-8 h-8 text-slate-500 mx-auto mb-2" />
                      <p className="text-sm font-bold text-slate-800">
                        {uploadLoading ? 'Scanning image for QR…' : 'Choose a QR screenshot or photo'}
                      </p>
                      <p className="text-xs text-slate-400 mt-1">PNG, JPG, WebP</p>
                    </div>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => e.target.files?.[0] && void handleFileUpload(e.target.files[0])}
                    />
                  </label>
                  {uploadError && (
                    <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
                      <ExclamationTriangleIcon className="w-4 h-4 shrink-0" />
                      <span>{uploadError}</span>
                    </div>
                  )}
                </div>
              )}

              {inputTab === 'camera' && (
                <div className="space-y-3">
                  {cameraOpen ? (
                    <QrScannerBox
                      onDecoded={(decoded) => void lookupAsset(decoded)}
                      onClose={() => setCameraOpen(false)}
                      lastScannedCode={lastScannedCode}
                    />
                  ) : (
                    <div className="p-6 border border-slate-200 rounded-xl bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-bold text-slate-800">Rear / Web Camera Ready</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Opens the shared `html5-qrcode` reader inside a bounded frame.
                        </p>
                      </div>
                      <Button onClick={() => setCameraOpen(true)}>
                        <CameraIcon className="w-4 h-4" />
                        <span>Start Camera</span>
                      </Button>
                    </div>
                  )}
                </div>
              )}

              {assetError && (
                <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 text-sm text-red-700">
                    <ExclamationTriangleIcon className="w-5 h-5 shrink-0 mt-0.5" />
                    <span>{assetError}</span>
                  </div>
                  <Button variant="secondary" onClick={() => setInputTab('manual')}>
                    Edit ID
                  </Button>
                </div>
              )}
            </Card>
          </div>

          <div className="lg:col-span-5">
            <Card className="overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-800">Today&apos;s Audits</h2>
                <Badge variant="brand">{recentAudits.length} logged</Badge>
              </div>
              {recentAudits.length === 0 ? (
                <div className="p-6 text-sm text-slate-500">
                  No audits recorded yet today. Look up an asset on the left to start.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {recentAudits.map((a, i) => (
                    <div key={i} className="px-5 py-3.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-800 truncate">{a.assets?.asset_name || '—'}</p>
                        {a.assets?.qr_code_id && (
                          <p className="text-xs font-mono text-teal-700">{a.assets.qr_code_id}</p>
                        )}
                      </div>
                      <div className="text-right shrink-0 space-y-1">
                        <Badge variant={CONDITION_BADGE_VARIANT[a.asset_condition] || 'neutral'}>
                          {a.asset_condition}
                        </Badge>
                        <p className="text-xs tabular-nums-ops text-slate-500">{a.inspection_time}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 lg:sticky lg:top-6 space-y-4">
            <Card accentBar>
              <div className="p-6 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-teal-700">Selected Asset</p>
                    <h2 className="text-lg font-bold text-slate-900 mt-0.5">{asset.asset_name}</h2>
                    {asset.qr_code_id && (
                      <p className="font-mono text-sm text-slate-600 mt-0.5">{asset.qr_code_id}</p>
                    )}
                  </div>
                  <Badge variant={asset.status === 'Active' ? 'active' : asset.status === 'Lost' ? 'warning' : 'neutral'}>
                    {asset.status}
                  </Badge>
                </div>

                <dl className="grid grid-cols-2 gap-3 text-xs">
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                    <dt className="font-bold uppercase tracking-wider text-slate-600">Category</dt>
                    <dd className="text-slate-800 font-semibold mt-1">{asset.category || '—'}</dd>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                    <dt className="font-bold uppercase tracking-wider text-slate-600">CSP Height</dt>
                    <dd className="text-slate-800 font-semibold tabular-nums-ops mt-1">
                      {asset.csp_height ? `${asset.csp_height} cm` : '—'}
                    </dd>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-100 col-span-2">
                    <dt className="font-bold uppercase tracking-wider text-slate-600">Location</dt>
                    <dd className="text-slate-800 font-semibold mt-1">{locationPath}</dd>
                  </div>
                </dl>

                <Button variant="secondary" className="w-full" onClick={handleReset}>
                  <XMarkIcon className="w-4 h-4" />
                  <span>Scan Different Asset</span>
                </Button>
              </div>
            </Card>
          </div>

          <div className="lg:col-span-7">
            <Card className="p-6 space-y-5">
              <div className="border-b border-slate-100 pb-4">
                <h2 className="text-lg font-bold text-slate-900">Audit Inspection Form</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Inspector: {user?.full_name || 'Unknown'} · {nowDisplay}
                </p>
              </div>

              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Usage Status <span className="text-red-500">*</span>
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {USAGE_OPTIONS.map((opt) => (
                    <label
                      key={opt.value}
                      className={`flex items-center gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                        usageStatus === opt.value
                          ? 'border-teal-600 bg-teal-50/70'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="usage"
                        value={opt.value}
                        checked={usageStatus === opt.value}
                        onChange={() => setUsageStatus(opt.value)}
                        className="accent-teal-600 w-4 h-4 shrink-0"
                      />
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${opt.dot}`} />
                      <div>
                        <p className="text-sm font-bold text-slate-800">{opt.label}</p>
                        <p className="text-xs text-slate-500">{opt.desc}</p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <Select
                label="Physical Condition *"
                value={physicalCondition}
                onChange={(e) => setPhysicalCondition(e.target.value)}
                options={[
                  { value: '', label: 'Select condition...' },
                  ...CONDITIONS.map((c) => ({ value: c.value, label: c.label })),
                ]}
              />

              <Textarea
                label="Remarks"
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Any observations or notes…"
              />

              <div>
                <label className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1.5">
                  Photo Evidence
                </label>
                <label className="block cursor-pointer">
                  <div className="border-2 border-dashed border-slate-300 hover:border-teal-500 rounded-xl p-4 text-center transition-colors bg-slate-50/50">
                    {photoPreview ? (
                      <div className="flex items-center gap-3 text-left">
                        <img
                          src={photoPreview}
                          alt="Preview"
                          className="w-14 h-14 object-cover rounded-lg border border-slate-200 shrink-0"
                        />
                        <div>
                          <p className="text-xs font-bold text-teal-700">Photo attached</p>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault()
                              setPhotoFile(null)
                              setPhotoPreview(null)
                            }}
                            className="text-xs text-red-600 hover:underline mt-0.5"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600">
                        <CameraIcon className="w-4 h-4 shrink-0" />
                        <span>Upload or Capture Photo</span>
                      </span>
                    )}
                  </div>
                  {!photoPreview && (
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0]
                        if (!f) return
                        setPhotoFile(f)
                        const reader = new FileReader()
                        reader.onload = (ev) => setPhotoPreview(ev.target.result)
                        reader.readAsDataURL(f)
                      }}
                    />
                  )}
                </label>
              </div>

              <Input
                label="Follow-up Action"
                value={followUp}
                onChange={(e) => setFollowUp(e.target.value)}
                placeholder="e.g. Schedule maintenance, report to office…"
              />

              {submitError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
                  {submitError}
                </div>
              )}

              <Button
                className="w-full py-3.5"
                disabled={submitting || !usageStatus || !physicalCondition}
                onClick={() => void handleSubmit()}
              >
                <CheckCircleIcon className="w-4 h-4" />
                <span>{submitting ? 'Submitting…' : 'Submit Audit Record'}</span>
              </Button>
            </Card>
          </div>
        </div>
      )}
    </div>
  )
}