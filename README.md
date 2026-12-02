# Hotel Management Portal

A Python and SQLite system for staff, guests, room bookings, GST billing and reports.
Built for Computational Thinking and Programming (2026CSAE100), Bennett University.

## Features
- Role-based login (admin and receptionist) with SHA-256 password hashes and 3 attempts
- Employee management (admin only)
- Customer management with validated mobile numbers and ID proof
- Room booking with automatic double-booking prevention (date-overlap check)
- Automatic billing: room charges + services + 12% GST, with itemised invoice
- Reports: rooms occupied today, revenue summary, customer booking history

## Tech
Python 3, SQLite (`sqlite3`), `hashlib`, `datetime`

## How to run (console version)
```
python hotel_management_m2.py
```

## How to run (web version)
[add the command here, e.g. python app.py inside the hotel-management-m2 folder, and any pip install needed]

## Demo logins
| Role | Username | Password |
|---|---|---|
| Admin | admin | admin123 |
| Receptionist | reception | hotel123 |

## Screenshots
![Dashboard](screenshots/fig07-dashboard.jpg)
![Booking conflict](screenshots/fig12-booking-room-already-booked.jpg)
![Invoice](screenshots/fig14-invoice.jpg)

## Team
| Name | Enrolment No. |
|---|---|
| Aleem Irfan | S26CSEU0513 |
| Navya | S26CSEU0492 |
| Bhat Naveed | S26CSEU0505 |
| Samar Veer Kalhria | S26CSEU0521 |
| Satyam Malik | S26CSEU0523 |

Faculty Guide: Mr. Mandeep
