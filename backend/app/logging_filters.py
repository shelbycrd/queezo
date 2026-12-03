"""Redact WebSocket tickets from log lines.

uvicorn logs each WebSocket handshake with its full path at INFO (even with --no-access-log), which would
include ``?ticket=…``. Tickets are single use and already consumed when the line is written, but they are
still credentials, so the value is replaced before any handler formats the record.
"""
import logging
import re

TICKET = re.compile(r'([?&]ticket=)[^&\s"\']+')


class TicketRedaction(logging.Filter):
    def filter(self, record):
        try:
            message = record.getMessage()
        except Exception:  # A malformed record is left for the handler to report.
            return True
        if 'ticket=' in message:
            record.msg = TICKET.sub(r'\1[redacted]', message)
            record.args = ()
        return True


def install_ticket_redaction(names=('uvicorn', 'uvicorn.error', 'uvicorn.access', 'websockets')):
    for name in names:
        log = logging.getLogger(name)
        if not any(isinstance(item, TicketRedaction) for item in log.filters):
            log.addFilter(TicketRedaction())
