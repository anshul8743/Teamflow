module.exports = (err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ message: 'Image must be 2 MB or smaller' });
  if (err.code === 11000) return res.status(409).json({ message: 'That email is already in use' });
  if (err.name === 'CastError') return res.status(404).json({ message: 'Not found' });
  console.error(err);
  res.status(err.status || 500).json({ message: err.status ? err.message : 'Something went wrong' });
};
