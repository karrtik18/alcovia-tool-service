'use strict';

const ERROR_HELP = {
  forbidden: 'Access denied. Stop and do not try another identity.',
  not_found: 'No matching record. Check the ID with the person or explain that the requested record is missing.',
  invalid_request: 'Check the arguments and constraints in the message. Ask for an alternative if a move is unavailable.',
  needs_clarification: 'Ask for the missing detail before making any change.',
};

class ToolError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const forbidden = (message) => new ToolError('forbidden', message);
const notFound = (message) => new ToolError('not_found', message);
const invalid = (message) => new ToolError('invalid_request', message);
const needsClarification = (message) => new ToolError('needs_clarification', message);

module.exports = { ToolError, ERROR_HELP, forbidden, notFound, invalid, needsClarification };
