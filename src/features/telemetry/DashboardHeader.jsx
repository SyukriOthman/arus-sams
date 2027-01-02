import { SignalIcon, ShieldExclamationIcon, ArrowPathIcon } from "@heroicons/react/24/outline";
import Button from "../../components/ui/Button";

const AUTHORIZED_ROLES = ["headmaster", "asset_teacher", "superadmin"];

export default function DashboardHeader({ 
  userRole, 
  loading, 
  isSyncing, 
  isGeneratingPlan, 
  hasActiveFloodCondition = false,
  onGeneratePlan, 
  onForceSync 
}) {
  const canTriggerEvacuation = AUTHORIZED_ROLES.includes(userRole);

  return (
    <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 mb-6">
      <h3 className="text-xl font-bold text-slate-800 flex items-center gap-2">
        <SignalIcon className="w-6 h-6 text-teal-600 shrink-0" />
        Early Warning Telemetry
      </h3>

      {canTriggerEvacuation && (
        <div className="flex flex-wrap gap-2.5">
          {hasActiveFloodCondition && (
            <Button
              variant="danger"
              onClick={onGeneratePlan}
              disabled={isGeneratingPlan || loading}
            >
              <ShieldExclamationIcon className={`w-5 h-5 ${isGeneratingPlan ? "animate-pulse" : ""}`} />
              {isGeneratingPlan ? "Generating Plan..." : "Confirm Evacuation"}
            </Button>
          )}
          
          <Button
            variant="secondary"
            onClick={onForceSync}
            disabled={isSyncing || loading}
          >
            <ArrowPathIcon className={`w-4 h-4 ${isSyncing ? "animate-spin" : ""}`} />
            {isSyncing ? "Syncing..." : "Force Sync"}
          </Button>
        </div>
      )}
    </div>
  );
}