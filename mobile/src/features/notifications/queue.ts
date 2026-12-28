/** OS reminders belong to the installation. Finish pending writes before logout cleanup,
 * then let the next account schedule. One rejected native call must not block the queue. */
export function notificationQueue() {
  let tail = Promise.resolve();
  return (operation: () => Promise<void>) => {
    const result = tail.then(operation);
    tail = result.catch(() => {});
    return result;
  };
}
