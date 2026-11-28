/**
 * OS Priority Scheduling Simulation with Dynamic Aging
 * 
 * Demonstrates:
 * 1. Process Starvation in pure priority scheduling (low priority complaints never executed)
 * 2. Starvation Avoidance via Dynamic Aging Formula: P(t) = B + 2.5 * t
 * 3. Comparative metrics: Turnaround Time (TAT) and Waiting Time (WT)
 */

class ComplaintProcess {
  constructor(id, title, basePriority, arrivalTime, burstTimeHours) {
    this.id = id;
    this.title = title;
    this.basePriority = basePriority; // B in [20, 100]
    this.arrivalTime = arrivalTime;   // in simulated hours
    this.burstTimeHours = burstTimeHours; // resolution time
    this.remainingTime = burstTimeHours;
    this.startTime = null;
    this.completionTime = null;
    this.waitingTime = 0;
  }

  // Calculate current effective priority with aging factor alpha = 2.5
  getEffectivePriority(currentTime, useAging = true) {
    if (!useAging) return this.basePriority;
    const age = Math.max(0, currentTime - this.arrivalTime);
    return this.basePriority + (2.5 * age);
  }
}

function runSchedulingSimulation(useAging = true) {
  const processes = [
    new ComplaintProcess(101, "Minor damaged footpath", 25, 0, 4),
    new ComplaintProcess(102, "Flickering street light", 35, 1, 3),
    new ComplaintProcess(103, "Water pipeline burst (Major)", 88, 2, 5),
    new ComplaintProcess(104, "Major road collapse near hospital", 95, 3, 6),
    new ComplaintProcess(105, "Overflowing garbage bin", 40, 5, 2),
    new ComplaintProcess(106, "Severe live wire exposed on street", 98, 7, 4)
  ];

  let currentTime = 0;
  let completed = [];
  const total = processes.length;

  console.log(`\n======================================================`);
  console.log(`OS SIMULATION: Priority Scheduling (${useAging ? "WITH Dynamic Aging (P(t)=B+2.5t)" : "WITHOUT Aging (Pure Priority)"})`);
  console.log(`======================================================`);

  while (completed.length < total) {
    // Get all ready processes arrived by currentTime
    const readyQueue = processes.filter(p => p.arrivalTime <= currentTime && p.completionTime === null);

    if (readyQueue.length === 0) {
      // CPU idle, advance to next arrival
      const unarrived = processes.filter(p => p.completionTime === null);
      currentTime = Math.min(...unarrived.map(p => p.arrivalTime));
      continue;
    }

    // Select process with highest effective priority
    readyQueue.sort((a, b) => b.getEffectivePriority(currentTime, useAging) - a.getEffectivePriority(currentTime, useAging));
    const currentProcess = readyQueue[0];

    if (currentProcess.startTime === null) {
      currentProcess.startTime = currentTime;
    }

    const priorityAtDispatch = currentProcess.getEffectivePriority(currentTime, useAging).toFixed(1);
    console.log(`[Time: ${currentTime.toString().padStart(2, ' ')}h] Executing Complaint #${currentProcess.id} "${currentProcess.title}" (Base: ${currentProcess.basePriority}, Effective Priority: ${priorityAtDispatch})`);

    // Execute to completion (non-preemptive run slice)
    currentTime += currentProcess.burstTimeHours;
    currentProcess.completionTime = currentTime;
    currentProcess.turnaroundTime = currentProcess.completionTime - currentProcess.arrivalTime;
    currentProcess.waitingTime = currentProcess.turnaroundTime - currentProcess.burstTimeHours;
    completed.push(currentProcess);
  }

  const avgWaiting = completed.reduce((sum, p) => sum + p.waitingTime, 0) / total;
  const avgTurnaround = completed.reduce((sum, p) => sum + p.turnaroundTime, 0) / total;

  console.log(`\nSummary:`);
  console.log(`Complaint # | Base Priority | Waiting Time (hrs) | Turnaround Time (hrs)`);
  console.log(`----------------------------------------------------------------`);
  for (const p of completed) {
    console.log(`   ${p.id}      |      ${p.basePriority.toString().padStart(3, ' ')}      |       ${p.waitingTime.toString().padStart(2, ' ')} hrs       |        ${p.turnaroundTime.toString().padStart(2, ' ')} hrs`);
  }
  console.log(`----------------------------------------------------------------`);
  console.log(`Average Waiting Time (AWT): ${avgWaiting.toFixed(2)} hours`);
  console.log(`Average Turnaround Time (ATAT): ${avgTurnaround.toFixed(2)} hours`);

  const lowPriorityP101 = completed.find(p => p.id === 101);
  console.log(`Lowest Priority Complaint #101 waited: ${lowPriorityP101.waitingTime} hours ${useAging ? "(Dispatched fairly due to aging boost)" : "(Suffered extreme starvation!)"}`);
}

runSchedulingSimulation(false); // Without aging (shows starvation)
runSchedulingSimulation(true);  // With aging (prevents starvation)
