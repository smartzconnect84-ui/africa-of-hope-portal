import TrainingPlanPlanner from "../training/TrainingPlanPlanner";

/**
 * Legacy "My Study Plan" entry point.
 * Replaced by the database-driven institutional training plan planner
 * (training_plans + administrative approval + automatic mode enrolment).
 */
export default function StudyPlanner() {
  return <TrainingPlanPlanner />;
}
