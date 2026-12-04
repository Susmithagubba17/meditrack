import React, { useState, useEffect, useCallback } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import api from '../../api/axios';
import { useSocket } from '../../context/SocketContext';

const CalendarView = () => {
  const { socket } = useSocket();
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedEvent, setSelectedEvent] = useState(null);

  const fetchAppointments = useCallback(async () => {
    try {
      const res = await api.get('/appointments');
      setAppointments(res.data.data || []);
    } catch (error) {
      console.error('Error fetching appointments:', error);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchAppointments();
  }, [fetchAppointments]);

  useEffect(() => {
    if (!socket) return;
    const handleRefresh = () => fetchAppointments();
    socket.on('appointment:created', handleRefresh);
    socket.on('appointment:updated', handleRefresh);
    return () => {
      socket.off('appointment:created', handleRefresh);
      socket.off('appointment:updated', handleRefresh);
    };
  }, [socket, fetchAppointments]);

  // Convert appointments to calendar events
  const getEvents = () => {
    return appointments.map(apt => ({
      id: apt._id,
      title: `${apt.patientId?.name || 'Unknown'}`,
      start: apt.dateTime,
      backgroundColor: getStatusColor(apt.status),
      borderColor: getStatusColor(apt.status),
      extendedProps: {
        status: apt.status,
        doctor: apt.doctorId?.name || 'N/A',
        patient: apt.patientId?.name || 'Unknown',
        reason: apt.reason
      }
    }));
  };

  const getStatusColor = (status) => {
    const colors = {
      scheduled: '#1a73e8',
      arrived: '#ffc107',
      'in-progress': '#6f42c1',
      completed: '#28a745',
      cancelled: '#dc3545',
      'no-show': '#6c757d'
    };
    return colors[status] || '#1a73e8';
  };

  const handleEventClick = (clickInfo) => {
    const { status, doctor, patient, reason } = clickInfo.event.extendedProps;
    setSelectedEvent({
      title: clickInfo.event.title,
      start: clickInfo.event.start,
      status,
      doctor,
      patient,
      reason
    });
  };

  if (loading) {
    return <div style={styles.loading}>Loading calendar...</div>;
  }

  return (
    <div style={styles.container}>
      <h3 style={styles.title}>📅 Appointment Calendar</h3>
      {selectedEvent && (
        <div style={styles.legend}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>📋 Appointment Details</strong>
            <button
              onClick={() => setSelectedEvent(null)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '16px' }}
            >
              ✖
            </button>
          </div>
          <p style={{ margin: '6px 0 2px 0' }}><strong>👤 Patient:</strong> {selectedEvent.patient}</p>
          <p style={{ margin: '2px 0' }}><strong>👨‍⚕️ Doctor:</strong> {selectedEvent.doctor}</p>
          <p style={{ margin: '2px 0' }}><strong>📝 Reason:</strong> {selectedEvent.reason}</p>
          <p style={{ margin: '2px 0' }}><strong>📊 Status:</strong> {selectedEvent.status}</p>
        </div>
      )}
      <div style={styles.calendarWrapper}>
        <FullCalendar
          plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
          headerToolbar={{
            left: 'prev,next today',
            center: 'title',
            right: 'dayGridMonth,timeGridWeek,timeGridDay'
          }}
          initialView="dayGridMonth"
          editable={false}
          selectable={true}
          selectMirror={true}
          dayMaxEvents={true}
          weekends={true}
          events={getEvents()}
          eventClick={handleEventClick}
          height="auto"
        />
      </div>
      <div style={styles.legend}>
        <h4>Status Legend</h4>
        <div style={styles.legendItems}>
          <span style={{...styles.legendItem, backgroundColor: '#1a73e8'}}>Scheduled</span>
          <span style={{...styles.legendItem, backgroundColor: '#ffc107'}}>Arrived</span>
          <span style={{...styles.legendItem, backgroundColor: '#6f42c1'}}>In Progress</span>
          <span style={{...styles.legendItem, backgroundColor: '#28a745'}}>Completed</span>
          <span style={{...styles.legendItem, backgroundColor: '#dc3545'}}>Cancelled</span>
        </div>
      </div>
    </div>
  );
};

const styles = {
  container: {
    padding: '20px',
    background: 'white',
    borderRadius: '8px',
    boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
  },
  title: {
    marginBottom: '20px',
    color: '#333'
  },
  calendarWrapper: {
    marginBottom: '20px'
  },
  loading: {
    textAlign: 'center',
    padding: '40px',
    color: '#666'
  },
  legend: {
    marginTop: '20px',
    padding: '15px',
    background: '#f8f9fa',
    borderRadius: '8px'
  },
  legendItems: {
    display: 'flex',
    gap: '15px',
    flexWrap: 'wrap',
    marginTop: '10px'
  },
  legendItem: {
    padding: '4px 12px',
    borderRadius: '4px',
    color: 'white',
    fontSize: '12px',
    fontWeight: '500'
  }
};

export default CalendarView;