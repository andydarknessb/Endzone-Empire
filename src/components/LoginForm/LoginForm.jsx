import React, { useState } from 'react';
import { useDispatch } from 'react-redux';
import {useSelector} from 'react-redux';
import { Link } from 'react-router-dom';
import { Button } from '@mui/material';
import './LoginForm.css';

function LoginForm({ notice }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const errors = useSelector(store => store.errors);
  const dispatch = useDispatch();

  const login = (event) => {
    event.preventDefault();

    if (username && password) {
      dispatch({
        type: 'LOGIN',
        payload: {
          username: username,
          password: password,
        },
      });
    } else {
      dispatch({ type: 'LOGIN_INPUT_ERROR' });
    }
  }; // end login

  return (
    <form className="formPanel" onSubmit={login}>
      <h2>Login</h2>
      {notice && <p>{notice}</p>}
      {errors.loginMessage && (
        <p className="alert" role="alert">
          {errors.loginMessage}
        </p>
      )}
      <div>
        <label htmlFor="username">
          Username:
          <input
            id="username"
            type="text"
            name="username"
            required
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
        </label>
      </div>
      <div>
        <label htmlFor="password">
          Password:
          <input
            id="password"
            type="password"
            name="password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
      </div>
      <div>
        <Button type="submit" name="submit" variant="contained" color="primary">
          Log In
        </Button>
      </div>
      <div>
        <Link to="/forgot-password">Forgot password?</Link>
      </div>
    </form>
  );
}

export default LoginForm;
