import Card from "../../components/ui/Card";
import Badge from "../../components/ui/Badge";
import { getStationColor } from "./stationColors";
import { CheckCircleIcon, ExclamationTriangleIcon, ShieldExclamationIcon, ExclamationCircleIcon } from "@heroicons/react/24/outline";

export default function TelemetryCard({ node }) {
  const getStatusStyles = (status) => {
    switch (status) {
      case "normal":
        return { text: "text-emerald-800", variant: "active", icon: CheckCircleIcon };
      case "alert":
        return { text: "text-amber-800", variant: "alert", icon: ExclamationTriangleIcon };
      case "warning":
        return { text: "text-orange-800", variant: "warning", icon: ExclamationTriangleIcon };
      case "danger":
        return { text: "text-red-800", variant: "danger", icon: ShieldExclamationIcon };
      default:
        return { text: "text-slate-600", variant: "neutral", icon: ExclamationCircleIcon };
    }
  };

  const style = getStatusStyles(node.status);
  const stationColor = getStationColor(node.priority);

  return (
    <Card className={`p-6 overflow-hidden border-slate-200 border-t-4 ${stationColor.topBorder} transition-all hover:shadow-md`}>
      <div className="flex justify-between items-center mb-3">
        <span
          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold tabular-nums-ops border ${stationColor.badgeClass}`}
        >
          #{node.priority}
        </span>
        <style.icon className={`w-6 h-6 ${style.text} shrink-0`} />
      </div>

      <h4 className="font-bold text-slate-900 text-lg leading-tight mb-4">
        {node.stationName}
      </h4>

      <div className="mt-6 flex items-end justify-between">
        <div>
          <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">
            Current Water Level
          </p>
          <p className={`text-4xl font-black tabular-nums-ops ${style.text}`}>
            {node.currentLevel} <span className="text-lg font-bold opacity-60">m</span>
          </p>
        </div>

        <div className="text-right">
          <p className="text-xs font-bold tabular-nums-ops text-slate-600 uppercase">
            Danger: {node.dangerLevel}m
          </p>
        </div>
      </div>

      <div className="mt-6 pt-4 border-t border-slate-100 flex justify-between items-center">
        <Badge variant={style.variant} icon={style.icon}>
          {node.status}
        </Badge>
        <span className="text-[10px] font-bold tabular-nums-ops text-slate-600 uppercase">
          Updated: {node.lastUpdated}
        </span>
      </div>
    </Card>
  );
}