let ioInstance = null;

const setIO = (io) => {
  ioInstance = io;
};

const getIO = () => {
  if (!ioInstance) {
    console.warn('Socket.io instance not initialized');
  }
  return ioInstance;
};

module.exports = {
  setIO,
  getIO
}; 