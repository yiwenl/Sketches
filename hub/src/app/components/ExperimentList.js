import styles from "../styles/Experiments.module.css";
import ExperimentItem from "./ExperimentItem";

export default function ExperimentList({ experiments }) {
  return (
    <div className={styles.listContainer}>
      {experiments.map((experiment) => (
        <ExperimentItem key={experiment.id} index={experiment.id} experiment={experiment} />
      ))}
    </div>
  );
}
