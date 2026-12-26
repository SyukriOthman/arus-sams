import { useState } from 'react'
import {
  toggleSafeZone,
  deleteLocation,
  getCumulativeElevation,
  SAFE_ZONE_THRESHOLD_CM,
} from '../hooks/useLocations'
import Badge from './ui/Badge'
import Button from './ui/Button'
import {
  ChevronDownIcon,
  ChevronRightIcon,
  PlusIcon,
  TrashIcon,
  CheckCircleIcon,
  ShieldCheckIcon,
  PencilSquareIcon,
  ExclamationTriangleIcon,
  CubeIcon,
  QrCodeIcon,
} from '@heroicons/react/24/outline'

const TYPE_VARIANTS = {
  block: 'brand',
  floor: 'warning',
  room: 'neutral',
}

function getSubtreeAssetStats(node, directAssetCounts, tempSafeZoneCounts) {
  let totalAssets = directAssetCounts[node.location_id] || 0
  let tempAssets = tempSafeZoneCounts[node.location_id] || 0

  if (node.children && node.children.length > 0) {
    node.children.forEach(child => {
      const childStats = getSubtreeAssetStats(child, directAssetCounts, tempSafeZoneCounts)
      totalAssets += childStats.totalAssets
      tempAssets += childStats.tempAssets
    })
  }

  return { totalAssets, tempAssets }
}

function MetadataChips({
  node,
  cumulative,
  isRoom,
  isGroundRisk,
  totalAssets,
  tempAssets,
}) {
  return (
    <>
      <div className="flex items-center flex-wrap gap-2">
        <span className="font-bold text-slate-900">{node.location_name}</span>
        <Badge variant={TYPE_VARIANTS[node.location_type]}>
          {node.location_type}
        </Badge>

        {isRoom && node.is_safe_zone && (
          <Badge variant="active" icon={ShieldCheckIcon}>
            Safe Zone
          </Badge>
        )}

        {isGroundRisk && !node.is_safe_zone && (
          <span
            title={`Below ${SAFE_ZONE_THRESHOLD_CM}cm safe elevation threshold`}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded-full"
          >
            <ExclamationTriangleIcon className="w-3 h-3" />
            Flood-Risk
          </span>
        )}

        {totalAssets > 0 && (
          <span
            title={`${totalAssets} ${totalAssets === 1 ? 'asset' : 'assets'} in this location`}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 bg-white/90 border border-slate-200 px-2 py-0.5 rounded-full"
          >
            <CubeIcon className="w-3 h-3 text-slate-500" />
            {totalAssets}
          </span>
        )}

        {tempAssets > 0 && (
          <span
            title={`${tempAssets} evacuated asset(s) temporarily stored here`}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-900 bg-amber-200/80 border border-amber-300 px-2 py-0.5 rounded-full"
          >
            +{tempAssets}
          </span>
        )}
      </div>

      <div className="text-[11px] mt-1.5 text-slate-500 font-medium flex flex-wrap items-center gap-2">
        <span className="bg-white/80 border border-slate-200/80 px-1.5 py-0.5 rounded text-slate-600">
          Offset: +{node.elevation_offset}cm
        </span>
        <span className="w-1 h-1 bg-slate-300 rounded-full" />
        <span
          className={`font-bold ${
            cumulative >= SAFE_ZONE_THRESHOLD_CM ? 'text-teal-700' : 'text-slate-600'
          }`}
        >
          Abs: {cumulative}cm
        </span>
      </div>
    </>
  )
}

export default function LocationTreeNode({
  node,
  flatList,
  directAssetCounts = {},
  tempSafeZoneCounts = {},
  onReload,
  onAddChild,
  onEditNode,
  onPrintQr,
  canEdit,
}) {
  const [expanded, setExpanded] = useState(true)
  const cumulative = getCumulativeElevation(node, flatList)
  const hasChildren = node.children && node.children.length > 0
  const isBlock = node.location_type === 'block'
  const isFloor = node.location_type === 'floor'
  const isRoom = node.location_type === 'room'
  const isGroundRisk = isRoom && cumulative < SAFE_ZONE_THRESHOLD_CM

  const { totalAssets, tempAssets } = getSubtreeAssetStats(
    node,
    directAssetCounts,
    tempSafeZoneCounts
  )
  const directAssets = directAssetCounts[node.location_id] || 0

  const handleToggleSafeZone = async () => {
    if (!isRoom) return

    if (!node.is_safe_zone && cumulative < SAFE_ZONE_THRESHOLD_CM) {
      const proceed = window.confirm(
        `Warning: "${node.location_name}" is only ${cumulative}cm above ground (below the ${SAFE_ZONE_THRESHOLD_CM}cm safe threshold).\n\nAre you sure you want to mark this ground-level room as an evacuation Safe Zone?`
      )
      if (!proceed) return
    }

    try {
      await toggleSafeZone(node.location_id, node.is_safe_zone)
      onReload()
    } catch (err) {
      alert('Error: ' + err.message)
    }
  }

  const handleDelete = async () => {
    if (hasChildren) {
      alert(`Cannot delete "${node.location_name}" — remove its child floors/rooms first.`)
      return
    }
    if (directAssets > 0) {
      alert(
        `Cannot delete "${node.location_name}" — ${directAssets} asset(s) are currently located here. Reassign or return those assets in the Asset Master List first.`
      )
      return
    }
    if (!window.confirm(`Delete "${node.location_name}"?`)) return

    try {
      await deleteLocation(node.location_id)
      onReload()
    } catch (err) {
      alert('Error: ' + err.message)
    }
  }

  const renderActions = (compact = false) =>
    canEdit && (
      <div
        className={`flex items-center flex-wrap gap-1.5 ${
          compact
            ? 'mt-2.5 pt-2 border-t border-slate-200 justify-end'
            : 'mt-3.5 pt-3 border-t border-slate-200'
        }`}
      >
        {node.location_type !== 'room' && (
          <Button
            onClick={() => onAddChild(node)}
            variant="secondary"
            className="h-8 px-3 text-[11px] font-bold"
          >
            <PlusIcon className="w-3.5 h-3.5" />
            {node.location_type === 'block' ? 'Add Floor' : 'Add Room'}
          </Button>
        )}

        {isRoom && (
          <button
            type="button"
            onClick={handleToggleSafeZone}
            title={node.is_safe_zone ? 'Designated Safe Zone (click to toggle)' : 'Set as Safe Zone'}
            aria-label={node.is_safe_zone ? 'Designated Safe Zone' : 'Set as Safe Zone'}
            className={`h-8 w-8 inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
              node.is_safe_zone
                ? 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700'
                : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-100'
            }`}
          >
            <CheckCircleIcon className="w-4 h-4" />
          </button>
        )}

        {compact ? (
          <>
            <button
              type="button"
              onClick={() => onEditNode(node)}
              title="Edit room"
              aria-label="Edit room"
              className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <PencilSquareIcon className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleDelete}
              title="Delete room"
              aria-label="Delete room"
              className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-red-300 bg-white text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
            >
              <TrashIcon className="w-4 h-4" />
            </button>
          </>
        ) : (
          <>
            <Button
              onClick={() => onEditNode(node)}
              variant="secondary"
              className="h-8 px-2.5 text-[11px] font-bold"
            >
              <PencilSquareIcon className="w-3.5 h-3.5" />
              Edit
            </Button>

            <Button
              onClick={handleDelete}
              variant="cancel"
              className="h-8 px-2.5 text-[11px] font-bold"
            >
              <TrashIcon className="w-3.5 h-3.5" />
              Delete
            </Button>
          </>
        )}
      </div>
    )

  if (isRoom) {
    const roomSurface = node.is_safe_zone
      ? 'border-emerald-300 bg-emerald-50/75'
      : 'border-slate-300/90 bg-slate-100/90'

    return (
      <div
        className={`px-3.5 py-3 rounded-xl border shadow-2xs transition-all hover:shadow-sm flex flex-col justify-between min-w-0 ${roomSurface}`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <MetadataChips
              node={node}
              cumulative={cumulative}
              isRoom={isRoom}
              isGroundRisk={isGroundRisk}
              totalAssets={totalAssets}
              tempAssets={tempAssets}
            />
          </div>
        </div>
        {renderActions(true)}
      </div>
    )
  }

  if (isFloor) {
    const childRooms = (node.children || []).filter(c => c.location_type === 'room')
    const otherChildren = (node.children || []).filter(c => c.location_type !== 'room')

    return (
      <div className="rounded-xl border border-amber-200/90 border-l-4 border-l-amber-500 bg-amber-50/45 p-4 shadow-2xs">
        <div className="flex items-start gap-2.5">
          {hasChildren ? (
            <button
              onClick={() => setExpanded(!expanded)}
              className="text-amber-700 p-1 hover:bg-amber-100/80 rounded-lg transition-colors mt-0.5 shrink-0"
              aria-label={expanded ? 'Collapse floor' : 'Expand floor'}
            >
              {expanded ? (
                <ChevronDownIcon className="w-4 h-4" />
              ) : (
                <ChevronRightIcon className="w-4 h-4" />
              )}
            </button>
          ) : (
            <div className="w-6 shrink-0" />
          )}

          <div className="flex-1 min-w-0">
<<<<<<< HEAD
            {/* Name + badges row */}
            <div className="flex items-center flex-wrap gap-2">
              <span className="font-bold text-slate-800">{node.location_name}</span>
              <Badge variant={TYPE_VARIANTS[node.location_type]}>
                {node.location_type}
              </Badge>

              {isRoom && node.is_safe_zone && (
                <Badge variant="active" icon={ShieldCheckIcon}>
                  Safe Zone
                </Badge>
              )}

              {isGroundRisk && !node.is_safe_zone && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                  <ExclamationTriangleIcon className="w-3 h-3" />
                  Flood-Risk Level
                </span>
              )}

              {totalAssets > 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-full">
                  <CubeIcon className="w-3 h-3 text-slate-500" />
                  {totalAssets} {totalAssets === 1 ? 'Asset' : 'Assets'}
                </span>
              )}

              {tempAssets > 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded-full">
                  +{tempAssets} Evacuated Here
                </span>
              )}
            </div>

            {/* Elevation info */}
            <div className="text-[11px] mt-1.5 text-slate-500 font-medium flex flex-wrap items-center gap-2">
              <span className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-600">
                Offset: +{node.elevation_offset}cm
              </span>
              <span className="w-1 h-1 bg-slate-300 rounded-full" />
              <span
                className={`font-bold ${
                  cumulative >= SAFE_ZONE_THRESHOLD_CM ? 'text-teal-600' : 'text-slate-600'
                }`}
              >
                Absolute: {cumulative}cm
              </span>
            </div>

            {/* Action buttons */}
            {canEdit && (
              <div className="flex flex-wrap gap-2 mt-4 pt-3 border-t border-slate-100">
                {node.location_type !== 'room' && (
                  <Button
                    onClick={() => onAddChild(node)}
                    variant="secondary"
                    className="h-8 px-3 text-[11px] font-bold"
                  >
                    <PlusIcon className="w-3.5 h-3.5" />
                    {node.location_type === 'block' ? 'Add Floor' : 'Add Room'}
                  </Button>
                )}

                {isRoom && (
                  <Button
                    onClick={handleToggleSafeZone}
                    variant={node.is_safe_zone ? 'primary' : 'secondary'}
                    className={`h-8 px-3 text-[11px] font-bold ${
                      node.is_safe_zone ? 'bg-teal-600 text-white' : ''
                    }`}
                  >
                    <CheckCircleIcon className="w-3.5 h-3.5" />
                    {node.is_safe_zone ? 'Safe Zone' : 'Set Safe'}
                  </Button>
                )}

                {isRoom && onPrintQr && (
                  <Button
                    onClick={() => onPrintQr([node])}
                    variant="secondary"
                    className="h-8 px-3 text-[11px] font-bold"
                  >
                    <QrCodeIcon className="w-3.5 h-3.5" />
                    Print QR
                  </Button>
                )}

                <Button
                  onClick={() => onEditNode(node)}
                  variant="secondary"
                  className="h-8 px-3 text-[11px] font-bold"
                >
                  <PencilSquareIcon className="w-3.5 h-3.5" />
                  Edit
                </Button>

                <Button
                  onClick={handleDelete}
                  variant="danger"
                  className="h-8 px-3 text-[11px] font-bold"
                >
                  <TrashIcon className="w-3.5 h-3.5" />
                  Delete
                </Button>
              </div>
            )}
=======
            <MetadataChips
              node={node}
              cumulative={cumulative}
              isRoom={false}
              isGroundRisk={false}
              totalAssets={totalAssets}
              tempAssets={tempAssets}
            />
            {renderActions(false)}
>>>>>>> f32c822 (feat(evacuation): add capacity-aware routing and protect-in-place support)
          </div>
        </div>

        {expanded && childRooms.length > 0 && (
          <div className="mt-3.5 pt-3.5 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
            {childRooms.map(room => (
              <LocationTreeNode
                key={room.location_id}
                node={room}
                flatList={flatList}
                directAssetCounts={directAssetCounts}
                tempSafeZoneCounts={tempSafeZoneCounts}
                onReload={onReload}
                onAddChild={onAddChild}
                onEditNode={onEditNode}
                canEdit={canEdit}
              />
            ))}
          </div>
        )}

        {expanded && otherChildren.length > 0 && (
          <div className="mt-3 space-y-2">
            {otherChildren.map(child => (
              <LocationTreeNode
                key={child.location_id}
                node={child}
                flatList={flatList}
                directAssetCounts={directAssetCounts}
                tempSafeZoneCounts={tempSafeZoneCounts}
                onReload={onReload}
                onAddChild={onAddChild}
                onEditNode={onEditNode}
                canEdit={canEdit}
              />
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div
      className={`rounded-2xl border shadow-sm p-4 md:p-5 ${
        isBlock
          ? 'border-slate-200 border-l-4 border-l-teal-500 bg-slate-50/90'
          : 'border-slate-200 bg-white'
      }`}
    >
      <div className="flex items-start gap-2.5">
        {hasChildren ? (
          <button
            onClick={() => setExpanded(!expanded)}
            className="text-slate-600 p-1 hover:bg-slate-200/70 rounded-lg transition-colors mt-0.5 shrink-0"
            aria-label={expanded ? 'Collapse block' : 'Expand block'}
          >
            {expanded ? (
              <ChevronDownIcon className="w-4 h-4" />
            ) : (
              <ChevronRightIcon className="w-4 h-4" />
            )}
          </button>
        ) : (
          <div className="w-6 shrink-0" />
        )}

        <div className="flex-1 min-w-0">
          <MetadataChips
            node={node}
            cumulative={cumulative}
            isRoom={false}
            isGroundRisk={false}
            totalAssets={totalAssets}
            tempAssets={tempAssets}
          />
          {renderActions(false)}
        </div>
      </div>

      {expanded && hasChildren && (
        <div className="mt-4 space-y-3 pl-0 md:pl-3">
          {node.children.map(child => (
            <LocationTreeNode
              key={child.location_id}
              node={child}
              flatList={flatList}
              directAssetCounts={directAssetCounts}
              tempSafeZoneCounts={tempSafeZoneCounts}
              onReload={onReload}
              onAddChild={onAddChild}
              onEditNode={onEditNode}
              onPrintQr={onPrintQr}
              canEdit={canEdit}
            />
          ))}
        </div>
      )}
    </div>
  )
}